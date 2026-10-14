import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import pytest
from sqlalchemy import update

from app.core.config import settings
from app.models.operations import AccountToken
from tests.test_features import photo_bytes
from tests.test_platform import PREFIX, account

pytestmark = pytest.mark.anyio


def mail_token(folder, kind):
    messages = [json.loads(file.read_text()) for file in Path(folder).glob("*.json")]
    message = next(m for m in messages if m["kind"] == kind)
    return parse_qs(urlparse(message["link"]).query)["token"][0]


async def test_private_photo_ownership_and_public_post_rejection(
    client_db, tmp_path, monkeypatch
):
    monkeypatch.setattr(settings, "MEDIA_ROOT", str(tmp_path))
    client, connection = client_db
    _, _, _, owner = await account(client, connection)
    _, _, _, other = await account(client, connection)
    photo = (
        await client.post(
            f"{PREFIX}/uploads?visibility=private",
            headers=owner,
            files={"file": ("private.png", photo_bytes(), "image/png")},
        )
    ).json()
    assert photo["visibility"] == "private"
    assert (await client.get(photo["url"])).status_code == 404
    assert (await client.get(photo["url"], headers=other)).status_code == 404
    result = await client.get(photo["url"], headers=owner)
    assert (
        result.status_code == 200
        and result.headers["Cache-Control"] == "private, no-store"
    )
    assert (
        await client.post(
            f"{PREFIX}/posts",
            headers=owner,
            json={"title": "Private", "content": "no leak", "image_ids": [photo["id"]]},
        )
    ).status_code == 422


async def test_reports_hide_restore_audit_and_author_suspension(client_db):
    client, connection = client_db
    user, payload, _, writer = await account(client, connection)
    _, _, _, reporter = await account(client, connection)
    _, _, _, admin = await account(client, connection, admin=True)
    post = (
        await client.post(
            f"{PREFIX}/posts",
            headers=writer,
            json={"title": "Moderate", "content": "content"},
        )
    ).json()
    report_data = {
        "target_type": "post",
        "target_id": post["id"],
        "reason": "abuse",
        "detail": "please review",
    }
    report = await client.post(f"{PREFIX}/reports", headers=reporter, json=report_data)
    assert report.status_code == 201, report.text
    assert (
        await client.post(f"{PREFIX}/reports", headers=reporter, json=report_data)
    ).status_code == 409
    assert (
        await client.get(f"{PREFIX}/admin/reports", headers=reporter)
    ).status_code == 403
    path = f"{PREFIX}/admin/reports/{report.json()['id']}"
    assert (
        await client.put(
            path, headers=reporter, json={"action": "hide", "note": "no access"}
        )
    ).status_code == 403
    for action in ["hide", "restore", "suspend", "unsuspend"]:
        response = await client.put(
            path, headers=admin, json={"action": action, "note": "reviewed"}
        )
        assert response.status_code == 200, response.text
        if action == "hide":
            assert (await client.get(f"{PREFIX}/posts/{post['id']}")).status_code == 404
            assert (await client.get(f"{PREFIX}/posts?search=Moderate")).json()[
                "total"
            ] == 0
        elif action == "restore":
            assert (await client.get(f"{PREFIX}/posts/{post['id']}")).status_code == 200
        elif action == "suspend":
            assert (
                await client.get(f"{PREFIX}/users/me", headers=writer)
            ).status_code == 401
            assert (
                await client.post(
                    f"{PREFIX}/auth/login",
                    json={"email": payload["email"], "password": payload["password"]},
                )
            ).status_code == 401
    assert (
        await client.post(
            f"{PREFIX}/auth/login",
            json={"email": payload["email"], "password": payload["password"]},
        )
    ).status_code == 200
    audits = (
        await client.get(f"{PREFIX}/admin/moderation-audit", headers=admin)
    ).json()
    assert audits["total"] == 4 and audits["items"][0]["action"] == "unsuspend"


async def test_blocks_filter_posts_comments_and_allow_unblocking(client_db):
    client, connection = client_db
    writer, _, _, a = await account(client, connection)
    viewer, _, _, b = await account(client, connection)
    post = (
        await client.post(
            f"{PREFIX}/posts",
            headers=a,
            json={"title": "blocked story", "content": "content"},
        )
    ).json()
    visible = (
        await client.post(
            f"{PREFIX}/posts",
            headers=b,
            json={"title": "my story", "content": "content"},
        )
    ).json()
    await client.post(
        f"{PREFIX}/posts/{visible['id']}/comments",
        headers=a,
        json={"content": "blocked comment"},
    )
    assert (
        await client.put(f"{PREFIX}/users/{writer['id']}/block", headers=b)
    ).status_code == 204
    assert (await client.get(f"{PREFIX}/users/me/blocks", headers=b)).json()[
        "total"
    ] == 1
    assert (await client.get(f"{PREFIX}/posts?search=blocked", headers=b)).json()[
        "total"
    ] == 0
    assert (
        await client.get(f"{PREFIX}/posts/{post['id']}", headers=b)
    ).status_code == 404
    assert (
        await client.get(f"{PREFIX}/posts/{visible['id']}/comments", headers=b)
    ).json()["total"] == 0
    assert (await client.get(f"{PREFIX}/posts/{post['id']}")).status_code == 200
    assert (
        await client.put(f"{PREFIX}/users/{viewer['id']}/block", headers=b)
    ).status_code == 422
    await client.delete(f"{PREFIX}/users/{writer['id']}/block", headers=b)
    assert (
        await client.get(f"{PREFIX}/posts/{post['id']}", headers=b)
    ).status_code == 200


async def test_email_verification_and_password_recovery_one_time_tokens(
    client_db, tmp_path, monkeypatch
):
    monkeypatch.setattr(settings, "EMAIL_BACKEND", "local")
    monkeypatch.setattr(settings, "LOCAL_MAIL_DIR", str(tmp_path))
    client, connection = client_db
    user, payload, tokens, headers = await account(client, connection)
    assert (
        await client.post(f"{PREFIX}/auth/email-verification/request", headers=headers)
    ).status_code == 202
    token = mail_token(tmp_path, "verify")
    assert (
        await client.post(
            f"{PREFIX}/auth/email-verification/confirm", json={"token": token}
        )
    ).status_code == 204
    assert (await client.get(f"{PREFIX}/users/me", headers=headers)).json()[
        "email_verified"
    ] is True
    assert (
        await client.post(
            f"{PREFIX}/auth/email-verification/confirm", json={"token": token}
        )
    ).status_code == 400
    request = await client.post(
        f"{PREFIX}/auth/password-reset/request", json={"email": payload["email"]}
    )
    unknown = await client.post(
        f"{PREFIX}/auth/password-reset/request",
        json={"email": "not-registered@example.com"},
    )
    assert (
        request.status_code == unknown.status_code == 202
        and request.json() == unknown.json()
    )
    reset = mail_token(tmp_path, "reset")
    assert reset not in request.text
    assert (
        await client.post(
            f"{PREFIX}/auth/password-reset/confirm",
            json={"token": reset, "new_password": "Changed-stage-123!"},
        )
    ).status_code == 204
    assert (await client.get(f"{PREFIX}/users/me", headers=headers)).status_code == 401
    assert (
        await client.post(
            f"{PREFIX}/auth/password-reset/confirm",
            json={"token": reset, "new_password": "Replay-password-123"},
        )
    ).status_code == 400
    assert (
        await client.post(
            f"{PREFIX}/auth/login",
            json={"email": payload["email"], "password": "Changed-stage-123!"},
        )
    ).status_code == 200


async def test_expired_reset_does_not_change_password(client_db, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "EMAIL_BACKEND", "local")
    monkeypatch.setattr(settings, "LOCAL_MAIL_DIR", str(tmp_path))
    client, connection = client_db
    _, payload, _, _ = await account(client, connection)
    await client.post(
        f"{PREFIX}/auth/password-reset/request", json={"email": payload["email"]}
    )
    token = mail_token(tmp_path, "reset")
    await connection.execute(
        update(AccountToken).values(
            expires_at=datetime.now(timezone.utc) - timedelta(seconds=1)
        )
    )
    assert (
        await client.post(
            f"{PREFIX}/auth/password-reset/confirm",
            json={"token": token, "new_password": "Different-stage-123"},
        )
    ).status_code == 400
    assert (
        await client.post(
            f"{PREFIX}/auth/login",
            json={"email": payload["email"], "password": payload["password"]},
        )
    ).status_code == 200


async def test_event_reminders_are_deduplicated(client_db):
    from sqlalchemy.ext.asyncio import AsyncSession

    from app.services.maintenance import reminders
    from tests.test_features import artist

    client, connection = client_db
    _, _, _, admin = await account(client, connection, admin=True)
    _, _, _, fan = await account(client, connection)
    target = await artist(client, admin)
    event = (
        await client.post(
            f"{PREFIX}/events",
            headers=admin,
            json={
                "artist_id": target["id"],
                "title": "Upcoming reminder",
                "kind": "concert",
                "starts_at": (
                    datetime.now(timezone.utc) + timedelta(hours=12)
                ).isoformat(),
            },
        )
    ).json()
    await client.put(f"{PREFIX}/artists/{target['id']}/follow", headers=fan)
    await client.put(f"{PREFIX}/events/{event['id']}/save", headers=fan)
    async with AsyncSession(
        bind=connection,
        expire_on_commit=False,
        join_transaction_mode="create_savepoint",
    ) as db:
        assert await reminders(db) == 1
        assert await reminders(db) == 0
    notices = (await client.get(f"{PREFIX}/notifications", headers=fan)).json()
    assert notices["items"][0]["kind"] == "reminder"


async def test_media_cleanup_dry_run_preserves_files_and_used_photos(
    client_db, tmp_path, monkeypatch
):
    from sqlalchemy.ext.asyncio import AsyncSession

    from app.models.features import Media
    from app.services.maintenance import cleanup_media

    monkeypatch.setattr(settings, "MEDIA_ROOT", str(tmp_path))
    client, connection = client_db
    _, _, _, owner = await account(client, connection)
    image = (
        await client.post(
            f"{PREFIX}/uploads",
            headers=owner,
            files={"file": ("unused.png", photo_bytes(), "image/png")},
        )
    ).json()
    await connection.execute(
        update(Media)
        .where(Media.id == image["id"])
        .values(created_at=datetime.now(timezone.utc) - timedelta(days=2))
    )
    async with AsyncSession(
        bind=connection,
        expire_on_commit=False,
        join_transaction_mode="create_savepoint",
    ) as db:
        assert await cleanup_media(db, False) == 1
    assert (tmp_path / f"{image['id']}.webp").is_file()
    await client.post(
        f"{PREFIX}/posts",
        headers=owner,
        json={
            "title": "Keep file",
            "content": "Used photo",
            "image_ids": [image["id"]],
        },
    )
    async with AsyncSession(
        bind=connection,
        expire_on_commit=False,
        join_transaction_mode="create_savepoint",
    ) as db:
        assert await cleanup_media(db, True) == 0
    assert (tmp_path / f"{image['id']}.webp").is_file()


async def test_report_hide_and_delete_restrict_public_photo_access(
    client_db, tmp_path, monkeypatch
):
    monkeypatch.setattr(settings, "MEDIA_ROOT", str(tmp_path))
    client, connection = client_db
    _, _, _, writer = await account(client, connection)
    _, _, _, reporter = await account(client, connection)
    _, _, _, admin = await account(client, connection, admin=True)
    image = (
        await client.post(
            f"{PREFIX}/uploads",
            headers=writer,
            files={"file": ("image.png", photo_bytes(), "image/png")},
        )
    ).json()
    post = (
        await client.post(
            f"{PREFIX}/posts",
            headers=writer,
            json={
                "title": "Photo safety",
                "content": "Review me",
                "image_ids": [image["id"]],
            },
        )
    ).json()
    report = (
        await client.post(
            f"{PREFIX}/reports",
            headers=reporter,
            json={
                "target_type": "post",
                "target_id": post["id"],
                "reason": "copyright",
            },
        )
    ).json()
    path = f"{PREFIX}/admin/reports/{report['id']}"
    await client.put(
        path, headers=admin, json={"action": "hide", "note": "Under review"}
    )
    assert (await client.get(image["url"])).status_code == 404
    await client.put(
        path, headers=admin, json={"action": "restore", "note": "Review completed"}
    )
    assert (await client.get(image["url"])).status_code == 200
    await client.put(
        path, headers=admin, json={"action": "delete", "note": "Retire content"}
    )
    assert (await client.get(image["url"])).status_code == 404
    assert (await client.get(image["url"], headers=writer)).status_code == 200
