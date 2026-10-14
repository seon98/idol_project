from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest

from app.core.config import settings
from tests.test_features import photo_bytes
from tests.test_platform import PREFIX, account

pytestmark = pytest.mark.anyio


async def setup_concert(client, connection, future=False, kind="concert"):
    _, _, _, admin = await account(client, connection, admin=True)
    artist = (
        await client.post(
            f"{PREFIX}/artists",
            headers=admin,
            json={"name": "Concert Artist", "slug": uuid4().hex},
        )
    ).json()
    response = await client.post(
        f"{PREFIX}/events",
        headers=admin,
        json={
            "artist_id": artist["id"],
            "title": "Our Encore",
            "kind": kind,
            "starts_at": (
                datetime.now(timezone.utc) + timedelta(days=10 if future else -10)
            ).isoformat(),
            "location": "STAGE Hall",
        },
    )
    assert response.status_code == 201, response.text
    return response.json(), admin


async def test_lounge_join_posts_and_leave(client_db):
    client, connection = client_db
    event, admin = await setup_concert(client, connection)
    _, _, _, member = await account(client, connection)
    listing = await client.get(f"{PREFIX}/lounges?period=past")
    assert listing.status_code == 200
    assert any(e["id"] == event["id"] for e in listing.json()["items"])
    assert (await client.get(f"{PREFIX}/lounges/{event['id']}")).json()[
        "member_count"
    ] == 0
    body = {
        "event_id": event["id"],
        "title": "기대평",
        "content": "다시 만나요",
        "category": "review",
    }
    assert (
        await client.post(f"{PREFIX}/posts", headers=member, json=body)
    ).status_code == 403
    for _ in range(2):
        assert (
            await client.put(f"{PREFIX}/lounges/{event['id']}/join", headers=member)
        ).status_code == 204
    assert (await client.get(f"{PREFIX}/users/me/lounges", headers=member)).json()[
        "total"
    ] == 1
    response = await client.post(f"{PREFIX}/posts", headers=member, json=body)
    assert response.status_code == 201, response.text
    post = response.json()
    assert post["artist_id"] == event["artist_id"] and post["event_id"] == event["id"]
    lounge = (await client.get(f"{PREFIX}/lounges/{event['id']}")).json()
    assert lounge["post_count"] == 1 and lounge["member_count"] == 1
    assert (
        await client.get(f"{PREFIX}/posts?event_id={event['id']}&category=review")
    ).json()["total"] == 1
    for _ in range(2):
        assert (
            await client.delete(f"{PREFIX}/lounges/{event['id']}/join", headers=member)
        ).status_code == 204
    assert (await client.get(f"{PREFIX}/users/me/lounges", headers=member)).json()[
        "total"
    ] == 0
    assert (await client.get(f"{PREFIX}/posts/{post['id']}")).status_code == 200
    assert (
        await client.delete(f"{PREFIX}/events/{event['id']}", headers=admin)
    ).status_code == 204
    assert (await client.get(f"{PREFIX}/posts/{post['id']}")).json()["event_id"] is None


async def test_nonconcert_and_invalid_lounge_requests(client_db):
    client, connection = client_db
    event, admin = await setup_concert(client, connection, kind="broadcast")
    assert (await client.get(f"{PREFIX}/lounges/{event['id']}")).status_code == 422
    assert (
        await client.put(f"{PREFIX}/lounges/{event['id']}/join", headers=admin)
    ).status_code == 422
    assert (await client.get(f"{PREFIX}/lounges?period=wrong")).status_code == 422
    assert (await client.get(f"{PREFIX}/users/me/lounges")).status_code == 401
    assert (
        await client.put(f"{PREFIX}/lounges/9223372036854775807/join", headers=admin)
    ).status_code == 404


async def test_passport_privacy_updates_deletion_and_snapshots(
    client_db, tmp_path, monkeypatch
):
    monkeypatch.setattr(settings, "MEDIA_ROOT", str(tmp_path))
    client, connection = client_db
    event, admin = await setup_concert(client, connection)
    _, _, _, owner = await account(client, connection)
    _, _, _, other = await account(client, connection)
    upload = await client.post(
        f"{PREFIX}/uploads",
        headers=owner,
        files={"file": ("cover.png", photo_bytes(), "image/png")},
    )
    image = upload.json()
    payload = {
        "event_id": event["id"],
        "rating": 4,
        "note": "함께한 밤",
        "favorite_song": "Encore",
        "cover_id": image["id"],
    }
    assert (
        await client.post(f"{PREFIX}/users/me/passport", headers=other, json=payload)
    ).status_code == 403
    response = await client.post(
        f"{PREFIX}/users/me/passport", headers=owner, json=payload
    )
    assert response.status_code == 201, response.text
    entry = response.json()
    assert (
        entry["cover"]["id"] == image["id"] and entry["artist_name"] == "Concert Artist"
    )
    assert (
        await client.post(f"{PREFIX}/users/me/passport", headers=owner, json=payload)
    ).status_code == 409
    assert (await client.get(f"{PREFIX}/users/me/passport", headers=owner)).json()[
        "total"
    ] == 1
    assert (await client.get(f"{PREFIX}/users/me/passport", headers=other)).json()[
        "total"
    ] == 0
    path = f"{PREFIX}/users/me/passport/{entry['id']}"
    assert (await client.get(path, headers=other)).status_code == 404
    assert (
        await client.put(path, headers=other, json={"note": "hijack"})
    ).status_code == 404
    assert (await client.delete(path, headers=other)).status_code == 404
    assert (
        await client.delete(f"{PREFIX}/uploads/{image['id']}", headers=owner)
    ).status_code == 409
    updated = await client.put(
        path,
        headers=owner,
        json={"rating": 5, "note": "수정한 추억", "cover_id": image["id"]},
    )
    assert updated.status_code == 200 and updated.json()["note"] == "수정한 추억"
    await client.delete(f"{PREFIX}/events/{event['id']}", headers=admin)
    remaining = (await client.get(path, headers=owner)).json()
    assert remaining["event_id"] is None and remaining["title"] == "Our Encore"
    assert (await client.delete(path, headers=owner)).status_code == 204
    assert (await client.get(path, headers=owner)).status_code == 404
    assert (
        await client.delete(f"{PREFIX}/uploads/{image['id']}", headers=owner)
    ).status_code == 204


@pytest.mark.parametrize("future,kind", [(True, "concert"), (False, "birthday")])
async def test_passport_requires_started_concert(client_db, future, kind):
    client, connection = client_db
    event, user = await setup_concert(client, connection, future=future, kind=kind)
    assert (
        await client.post(
            f"{PREFIX}/users/me/passport", headers=user, json={"event_id": event["id"]}
        )
    ).status_code == 422


async def test_experience_input_validation(client_db):
    client, connection = client_db
    event, user = await setup_concert(client, connection)
    assert (await client.get(f"{PREFIX}/users/me/passport")).status_code == 401
    for invalid in [
        {"rating": 0},
        {"rating": 6},
        {"cover_id": "../path"},
        {"note": "x" * 10001},
    ]:
        assert (
            await client.post(
                f"{PREFIX}/users/me/passport",
                headers=user,
                json={"event_id": event["id"], **invalid},
            )
        ).status_code == 422
