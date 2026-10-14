from io import BytesIO
from uuid import uuid4

import pytest
from PIL import Image

from app.core.config import settings
from tests.test_platform import PREFIX, account

pytestmark = pytest.mark.anyio


def photo_bytes():
    buffer = BytesIO()
    Image.new("RGB", (40, 30), "#ef8150").save(buffer, format="PNG")
    return buffer.getvalue()


async def artist(client, admin):
    response = await client.post(
        f"{PREFIX}/artists",
        headers=admin,
        json={"name": "Feature Artist", "slug": uuid4().hex},
    )
    assert response.status_code == 201, response.text
    return response.json()


async def test_photos_categories_and_ownership(client_db, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "MEDIA_ROOT", str(tmp_path))
    client, connection = client_db
    _, _, _, owner = await account(client, connection)
    _, _, _, other = await account(client, connection)
    upload = await client.post(
        f"{PREFIX}/uploads",
        headers=owner,
        files={"file": ("photo.png", photo_bytes(), "image/png")},
    )
    assert upload.status_code == 201, upload.text
    image = upload.json()
    assert image["width"] == 40 and image["height"] == 30
    content = await client.get(image["url"])
    assert (
        content.status_code == 200 and content.headers["content-type"] == "image/webp"
    )
    with Image.open(BytesIO(content.content)) as converted:
        assert converted.format == "WEBP"
        assert not converted.getexif()
    body = {
        "title": "사진 후기",
        "content": "좋았던 공연",
        "category": "review",
        "image_ids": [image["id"]],
    }
    assert (
        await client.post(f"{PREFIX}/posts", headers=other, json=body)
    ).status_code == 403
    assert (
        await client.delete(f"{PREFIX}/uploads/{image['id']}", headers=other)
    ).status_code == 403
    response = await client.post(f"{PREFIX}/posts", headers=owner, json=body)
    assert response.status_code == 201, response.text
    post = response.json()
    assert post["category"] == "review" and post["images"][0]["id"] == image["id"]
    listing = await client.get(
        f"{PREFIX}/posts", params={"category": "review", "search": "사진 후기"}
    )
    assert listing.status_code == 200
    assert listing.json()["items"][0]["images"][0]["url"] == image["url"]
    assert (
        await client.delete(f"{PREFIX}/uploads/{image['id']}", headers=owner)
    ).status_code == 409
    update = await client.patch(
        f"{PREFIX}/posts/{post['id']}",
        headers=owner,
        json={
            "title": "사진 후기",
            "content": "수정",
            "category": "fanart",
            "image_ids": [],
        },
    )
    assert update.status_code == 200 and update.json()["images"] == []
    assert update.json()["category"] == "fanart"
    assert (
        await client.delete(f"{PREFIX}/uploads/{image['id']}", headers=owner)
    ).status_code == 204
    assert (await client.get(image["url"])).status_code == 404
    assert not list(tmp_path.glob("*.webp"))


@pytest.mark.parametrize(
    "file_name,data,mime,status",
    [
        ("fake.png", b"<script>alert(1)</script>", "image/png", 415),
        ("empty.png", b"", "image/png", 415),
        ("large.png", b"x" * (8 * 1024 * 1024 + 1), "image/png", 413),
    ],
)
async def test_invalid_photos(
    client_db, tmp_path, monkeypatch, file_name, data, mime, status
):
    monkeypatch.setattr(settings, "MEDIA_ROOT", str(tmp_path))
    client, connection = client_db
    _, _, _, headers = await account(client, connection)
    response = await client.post(
        f"{PREFIX}/uploads", headers=headers, files={"file": (file_name, data, mime)}
    )
    assert response.status_code == status, response.text
    assert not list(tmp_path.glob("*"))


async def test_photo_and_category_validation(client_db):
    client, connection = client_db
    _, _, _, headers = await account(client, connection)
    assert (
        await client.post(
            f"{PREFIX}/uploads", files={"file": ("x.png", photo_bytes(), "image/png")}
        )
    ).status_code == 401
    for body in [
        {"category": "unknown"},
        {"image_ids": ["a" * 32, "a" * 32]},
        {"image_ids": ["../path"]},
        {"image_ids": [uuid4().hex for _ in range(7)]},
    ]:
        response = await client.post(
            f"{PREFIX}/posts",
            headers=headers,
            json={"title": "test", "content": "test", **body},
        )
        assert response.status_code == 422
    assert (await client.get(f"{PREFIX}/posts?category=unknown")).status_code == 422


async def test_notifications_privacy_reading_and_fanout(client_db):
    client, connection = client_db
    _, _, _, admin = await account(client, connection, admin=True)
    _, _, _, follower = await account(client, connection)
    _, _, _, writer = await account(client, connection)
    data = await artist(client, admin)
    await client.put(f"{PREFIX}/artists/{data['id']}/follow", headers=follower)
    post = await client.post(
        f"{PREFIX}/posts",
        headers=writer,
        json={"artist_id": data["id"], "title": "새 소식", "content": "공연 이야기"},
    )
    assert post.status_code == 201, post.text
    post_id = post.json()["id"]
    follow_notifications = (
        await client.get(f"{PREFIX}/notifications", headers=follower)
    ).json()
    assert follow_notifications["unread_count"] == 1
    item = follow_notifications["items"][0]
    assert item["kind"] == "post" and item["href"] == f"/posts/{post_id}"
    assert (
        await client.put(f"{PREFIX}/notifications/{item['id']}/read", headers=writer)
    ).status_code == 404
    assert (
        await client.put(f"{PREFIX}/notifications/{item['id']}/read", headers=follower)
    ).status_code == 200
    assert (
        await client.get(f"{PREFIX}/notifications?unread_only=true", headers=follower)
    ).json()["total"] == 0
    comment = await client.post(
        f"{PREFIX}/posts/{post_id}/comments",
        headers=follower,
        json={"content": "반가워요"},
    )
    assert comment.status_code == 201, comment.text
    writer_items = (await client.get(f"{PREFIX}/notifications", headers=writer)).json()
    assert (
        writer_items["unread_count"] == 1
        and writer_items["items"][0]["kind"] == "comment"
    )
    await client.post(
        f"{PREFIX}/posts/{post_id}/comments",
        headers=writer,
        json={"content": "내 댓글"},
    )
    assert (await client.get(f"{PREFIX}/notifications", headers=writer)).json()[
        "total"
    ] == 1
    assert (
        await client.put(f"{PREFIX}/notifications/read-all", headers=writer)
    ).status_code == 204
    assert (await client.get(f"{PREFIX}/notifications", headers=writer)).json()[
        "unread_count"
    ] == 0
    assert (
        await client.delete(
            f"{PREFIX}/comments/{comment.json()['id']}", headers=follower
        )
    ).status_code == 204
    assert (await client.get(f"{PREFIX}/notifications", headers=writer)).json()[
        "total"
    ] == 0
    await client.delete(f"{PREFIX}/posts/{post_id}", headers=writer)
    assert (await client.get(f"{PREFIX}/notifications", headers=follower)).json()[
        "total"
    ] == 0
    assert (await client.get(f"{PREFIX}/notifications")).status_code == 401


async def test_calendar_permissions_time_filters_and_saves(client_db):
    client, connection = client_db
    _, _, _, admin = await account(client, connection, admin=True)
    _, _, _, follower = await account(client, connection)
    _, _, _, other = await account(client, connection)
    data = await artist(client, admin)
    await client.put(f"{PREFIX}/artists/{data['id']}/follow", headers=follower)
    body = {
        "artist_id": data["id"],
        "title": "컴백 라이브",
        "kind": "comeback",
        "starts_at": "2026-11-01T00:30:00+09:00",
        "ends_at": "2026-11-01T01:30:00+09:00",
        "location": "온라인",
    }
    assert (
        await client.post(f"{PREFIX}/events", headers=follower, json=body)
    ).status_code == 403
    response = await client.post(f"{PREFIX}/events", headers=admin, json=body)
    assert response.status_code == 201, response.text
    event = response.json()
    assert event["artist_name"] == data["name"]
    notifications = (
        await client.get(f"{PREFIX}/notifications", headers=follower)
    ).json()
    assert (
        notifications["unread_count"] == 1
        and notifications["items"][0]["kind"] == "schedule"
    )
    query = {
        "artist_id": data["id"],
        "starts_after": "2026-11-01T00:00:00+09:00",
        "starts_before": "2026-12-01T00:00:00+09:00",
    }
    assert (await client.get(f"{PREFIX}/events", params=query)).json()["total"] == 1
    assert (await client.get(f"{PREFIX}/users/me/events", headers=follower)).json()[
        "total"
    ] == 1
    assert (await client.get(f"{PREFIX}/users/me/events", headers=other)).json()[
        "total"
    ] == 0
    for _ in range(2):
        assert (
            await client.put(f"{PREFIX}/events/{event['id']}/save", headers=other)
        ).status_code == 204
    saved = (
        await client.get(f"{PREFIX}/users/me/events?saved_only=true", headers=other)
    ).json()
    assert saved["total"] == 1 and saved["items"][0]["is_saved"] is True
    assert (
        await client.put(
            f"{PREFIX}/events/{event['id']}",
            headers=admin,
            json={**body, "title": "수정한 일정"},
        )
    ).status_code == 200
    for _ in range(2):
        assert (
            await client.delete(f"{PREFIX}/events/{event['id']}/save", headers=other)
        ).status_code == 204
    assert (
        await client.get(f"{PREFIX}/users/me/events?saved_only=true", headers=other)
    ).json()["total"] == 0
    assert (
        await client.delete(f"{PREFIX}/events/{event['id']}", headers=follower)
    ).status_code == 403
    assert (
        await client.delete(f"{PREFIX}/events/{event['id']}", headers=admin)
    ).status_code == 204
    assert (await client.get(f"{PREFIX}/events/{event['id']}")).status_code == 404
    assert (await client.get(f"{PREFIX}/notifications", headers=follower)).json()[
        "total"
    ] == 0


@pytest.mark.parametrize(
    "patch",
    [
        {"starts_at": "2026-11-01T10:00:00"},
        {"ends_at": "2026-10-01T10:00:00+09:00"},
        {"kind": "unknown"},
        {"link_url": "javascript:alert(1)"},
    ],
)
async def test_invalid_calendar_input(client_db, patch):
    client, connection = client_db
    _, _, _, admin = await account(client, connection, admin=True)
    data = await artist(client, admin)
    body = {
        "artist_id": data["id"],
        "title": "일정",
        "starts_at": "2026-11-01T10:00:00+09:00",
        **patch,
    }
    assert (
        await client.post(f"{PREFIX}/events", headers=admin, json=body)
    ).status_code == 422
