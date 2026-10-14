from datetime import datetime, timedelta, timezone
from uuid import uuid4

import jwt
import pytest
from sqlalchemy import func, select, update

from app.core.config import settings
from app.models.auth_session import AuthSession
from app.models.community import Comment, PostLike
from app.models.user import User

pytestmark = pytest.mark.anyio
PREFIX = settings.API_V1_PREFIX


async def account(client, connection, admin=False):
    token = uuid4().hex
    data = {
        "email": f"{token}@example.com",
        "password": "test-password-123",
        "nickname": token,
    }
    response = await client.post(f"{PREFIX}/auth/signup", json=data)
    assert response.status_code == 201, response.text
    user = response.json()
    if admin:
        await connection.execute(
            update(User).where(User.id == user["id"]).values(role="ADMIN")
        )
    response = await client.post(
        f"{PREFIX}/auth/login",
        json={"email": data["email"], "password": data["password"]},
    )
    assert response.status_code == 200, response.text
    return (
        user,
        data,
        response.json(),
        {"Authorization": "Bearer " + response.json()["access_token"]},
    )


async def test_auth_lifecycle(client_db):
    client, connection = client_db
    user, data, tokens, headers = await account(client, connection)
    assert tokens["token_type"] == "bearer"
    me = await client.get(f"{PREFIX}/users/me", headers=headers)
    assert me.status_code == 200 and me.json()["id"] == user["id"]
    assert "password" not in me.text
    response = await client.patch(
        f"{PREFIX}/users/me",
        headers=headers,
        json={"nickname": "  " + uuid4().hex + "  "},
    )
    assert (
        response.status_code == 200
        and response.json()["nickname"] == response.json()["nickname"].strip()
    )
    rotated = await client.post(
        f"{PREFIX}/auth/refresh", json={"refresh_token": tokens["refresh_token"]}
    )
    assert rotated.status_code == 200
    assert rotated.json()["refresh_token"] != tokens["refresh_token"]
    assert (
        await client.post(
            f"{PREFIX}/auth/refresh", json={"refresh_token": tokens["refresh_token"]}
        )
    ).status_code == 401
    assert (
        await client.post(f"{PREFIX}/auth/logout", headers=headers)
    ).status_code == 204
    assert (await client.get(f"{PREFIX}/users/me", headers=headers)).status_code == 401
    assert (
        await client.post(
            f"{PREFIX}/auth/refresh",
            json={"refresh_token": rotated.json()["refresh_token"]},
        )
    ).status_code == 401
    assert (
        await connection.scalar(
            select(func.count())
            .select_from(AuthSession)
            .where(AuthSession.user_id == user["id"])
        )
        == 0
    )


async def test_bad_login_and_inactive_user(client_db):
    client, connection = client_db
    user, data, tokens, headers = await account(client, connection)
    wrong = await client.post(
        f"{PREFIX}/auth/login", json={"email": data["email"], "password": "wrong"}
    )
    unknown = await client.post(
        f"{PREFIX}/auth/login",
        json={"email": f"{uuid4().hex}@example.com", "password": "wrong"},
    )
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()
    await connection.execute(
        update(User).where(User.id == user["id"]).values(is_active=False)
    )
    assert (await client.get(f"{PREFIX}/users/me", headers=headers)).status_code == 401
    assert (
        await client.post(
            f"{PREFIX}/auth/login",
            json={"email": data["email"], "password": data["password"]},
        )
    ).status_code == 401
    assert (
        await client.post(
            f"{PREFIX}/auth/refresh", json={"refresh_token": tokens["refresh_token"]}
        )
    ).status_code == 401


@pytest.mark.parametrize(
    "mode",
    [
        "missing",
        "malformed",
        "tampered",
        "expired",
        "wrong_type",
        "unknown_session",
        "huge_id",
    ],
)
async def test_invalid_auth(client_db, mode):
    client, connection = client_db
    _, _, tokens, headers = await account(client, connection)
    if mode == "missing":
        headers = {}
    elif mode == "malformed":
        headers = {"Authorization": "Bearer nonsense"}
    elif mode == "tampered":
        claims = jwt.decode(tokens["access_token"], options={"verify_signature": False})
        headers = {
            "Authorization": "Bearer "
            + jwt.encode(
                claims, "another-key-that-is-over-32-characters", algorithm="HS256"
            )
        }
    else:
        claims = jwt.decode(tokens["access_token"], options={"verify_signature": False})
        if mode == "expired":
            claims["exp"] = datetime.now(timezone.utc) - timedelta(seconds=1)
        if mode == "wrong_type":
            claims["type"] = "refresh"
        if mode == "unknown_session":
            claims["sid"] = uuid4().hex
        if mode == "huge_id":
            claims["sub"] = str(10**30)
        headers = {
            "Authorization": "Bearer "
            + jwt.encode(
                claims, settings.JWT_SECRET_KEY.get_secret_value(), algorithm="HS256"
            )
        }
    response = await client.get(f"{PREFIX}/users/me", headers=headers)
    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


async def test_password_change_and_deactivation(client_db):
    client, connection = client_db
    _, data, tokens, headers = await account(client, connection)
    url = f"{PREFIX}/users/me/password"
    assert (
        await client.post(
            url,
            headers=headers,
            json={"current_password": "wrong", "new_password": "new-password-123"},
        )
    ).status_code == 400
    assert (
        await client.post(
            url,
            headers=headers,
            json={
                "current_password": data["password"],
                "new_password": "new-password-123",
            },
        )
    ).status_code == 204
    assert (await client.get(f"{PREFIX}/users/me", headers=headers)).status_code == 401
    login = await client.post(
        f"{PREFIX}/auth/login",
        json={"email": data["email"], "password": "new-password-123"},
    )
    assert login.status_code == 200
    headers = {"Authorization": "Bearer " + login.json()["access_token"]}
    assert (
        await client.request(
            "DELETE",
            f"{PREFIX}/users/me",
            headers=headers,
            json={"current_password": "new-password-123"},
        )
    ).status_code == 204
    assert (await client.get(f"{PREFIX}/users/me", headers=headers)).status_code == 401


async def test_community_lifecycle_and_permissions(client_db):
    client, connection = client_db
    _, _, _, admin = await account(client, connection, admin=True)
    user, _, _, member = await account(client, connection)
    _, _, _, other = await account(client, connection)
    data = {"name": "Test Artist", "slug": uuid4().hex, "description": "Artist profile"}
    assert (
        await client.post(f"{PREFIX}/artists", headers=member, json=data)
    ).status_code == 403
    assert (await client.post(f"{PREFIX}/artists", json=data)).status_code == 401
    artist = await client.post(f"{PREFIX}/artists", headers=admin, json=data)
    assert artist.status_code == 201, artist.text
    artist_id = artist.json()["id"]
    assert (
        await client.post(f"{PREFIX}/artists", headers=admin, json=data)
    ).status_code == 409
    assert (
        await client.put(
            f"{PREFIX}/artists/{artist_id}",
            headers=admin,
            json={**data, "name": "Changed Artist"},
        )
    ).status_code == 200
    for _ in range(2):
        assert (
            await client.put(f"{PREFIX}/artists/{artist_id}/follow", headers=member)
        ).status_code == 204
    assert (await client.get(f"{PREFIX}/artists/{artist_id}")).json()[
        "follower_count"
    ] == 1
    follows = (await client.get(f"{PREFIX}/users/me/follows", headers=member)).json()
    assert follows["total"] == 1 and follows["items"][0]["id"] == artist_id
    post = await client.post(
        f"{PREFIX}/posts",
        headers=member,
        json={"artist_id": artist_id, "title": "Test post", "content": "Post body"},
    )
    assert post.status_code == 201, post.text
    post_id = post.json()["id"]
    assert post.json()["author_id"] == user["id"]
    assert (
        await client.patch(
            f"{PREFIX}/posts/{post_id}",
            headers=other,
            json={"title": "Changed", "content": "Changed"},
        )
    ).status_code == 403
    assert (
        await client.delete(f"{PREFIX}/posts/{post_id}", headers=other)
    ).status_code == 403
    assert (
        await client.patch(
            f"{PREFIX}/posts/{post_id}",
            headers=member,
            json={"title": "Changed", "content": "Changed body"},
        )
    ).status_code == 200
    for _ in range(2):
        assert (
            await client.put(f"{PREFIX}/posts/{post_id}/like", headers=other)
        ).status_code == 204
    comment = await client.post(
        f"{PREFIX}/posts/{post_id}/comments", headers=other, json={"content": "Nice!"}
    )
    assert comment.status_code == 201
    comment_id = comment.json()["id"]
    assert (
        await client.patch(
            f"{PREFIX}/comments/{comment_id}", headers=member, json={"content": "No"}
        )
    ).status_code == 403
    assert (
        await client.delete(f"{PREFIX}/comments/{comment_id}", headers=member)
    ).status_code == 403
    assert (
        await client.patch(
            f"{PREFIX}/comments/{comment_id}", headers=other, json={"content": "Edited"}
        )
    ).status_code == 200
    posts = (
        await client.get(
            f"{PREFIX}/posts",
            params={"artist_id": artist_id, "search": "Changed", "limit": 1},
        )
    ).json()
    assert (
        posts["total"] == 1
        and posts["items"][0]["like_count"] == 1
        and posts["items"][0]["comment_count"] == 1
    )
    assert (await client.get(f"{PREFIX}/posts/{post_id}/comments")).json()["total"] == 1
    assert (
        await client.delete(f"{PREFIX}/artists/{artist_id}", headers=admin)
    ).status_code == 409
    for _ in range(2):
        assert (
            await client.delete(f"{PREFIX}/posts/{post_id}/like", headers=other)
        ).status_code == 204
        assert (
            await client.delete(f"{PREFIX}/artists/{artist_id}/follow", headers=member)
        ).status_code == 204
    assert (await client.get(f"{PREFIX}/posts/{post_id}")).json()["like_count"] == 0
    assert (
        await client.delete(f"{PREFIX}/posts/{post_id}", headers=admin)
    ).status_code == 204
    assert (
        await connection.scalar(
            select(func.count()).select_from(Comment).where(Comment.post_id == post_id)
        )
        == 0
    )
    assert (
        await connection.scalar(
            select(func.count())
            .select_from(PostLike)
            .where(PostLike.post_id == post_id)
        )
        == 0
    )
    assert (await client.get(f"{PREFIX}/posts/{post_id}")).status_code == 404
    assert (
        await client.delete(f"{PREFIX}/artists/{artist_id}", headers=admin)
    ).status_code == 204


@pytest.mark.parametrize(
    "url",
    [
        "/artists/9223372036854775807",
        "/posts/9223372036854775807",
        "/posts/9223372036854775807/comments",
    ],
)
async def test_missing_resources(client_db, url):
    client, _ = client_db
    assert (await client.get(PREFIX + url)).status_code == 404


@pytest.mark.parametrize(
    "url",
    [
        "/posts?limit=101",
        "/artists?offset=-1",
        "/posts/9999999999999999999999999999999",
    ],
)
async def test_invalid_pagination_or_id(client_db, url):
    client, _ = client_db
    assert (await client.get(PREFIX + url)).status_code == 422


async def test_invalid_content_and_privilege_escalation(client_db):
    client, connection = client_db
    _, _, _, headers = await account(client, connection)
    for payload in [
        {"title": " ", "content": "body"},
        {"title": "Title", "content": " "},
        {"title": "Title", "content": "body", "author_id": 1},
    ]:
        assert (
            await client.post(f"{PREFIX}/posts", headers=headers, json=payload)
        ).status_code == 422
    assert (
        await client.patch(
            f"{PREFIX}/users/me",
            headers=headers,
            json={"nickname": "test", "role": "ADMIN"},
        )
    ).status_code == 422
    assert (
        await client.post(
            f"{PREFIX}/posts",
            headers=headers,
            json={
                "title": "Title",
                "content": "body",
                "artist_id": 9223372036854775807,
            },
        )
    ).status_code == 404


async def test_profile_partial_update_and_privacy(client_db):
    client, connection = client_db
    user, _, _, headers = await account(client, connection)
    response = await client.patch(
        f"{PREFIX}/users/me",
        headers=headers,
        json={"bio": "Fan of K-pop", "avatar_url": "https://example.com/avatar.png"},
    )
    assert response.status_code == 200, response.text
    assert response.json()["nickname"] == user["nickname"]
    public = await client.get(f"{PREFIX}/users/{user['id']}")
    assert public.status_code == 200
    assert public.json()["bio"] == "Fan of K-pop"
    assert not {"email", "password_hash", "role", "is_active"}.intersection(
        public.json()
    )
    assert (
        await client.patch(
            f"{PREFIX}/users/me", headers=headers, json={"avatar_url": None}
        )
    ).json()["avatar_url"] == ""
    for data in [
        {},
        {"nickname": None},
        {"bio": None},
        {"avatar_url": "javascript:alert(1)"},
    ]:
        assert (
            await client.patch(f"{PREFIX}/users/me", headers=headers, json=data)
        ).status_code == 422
    await connection.execute(
        update(User).where(User.id == user["id"]).values(is_active=False)
    )
    assert (await client.get(f"{PREFIX}/users/{user['id']}")).status_code == 404


async def test_profile_nickname_conflict(client_db):
    client, connection = client_db
    first, _, _, _ = await account(client, connection)
    _, _, _, headers = await account(client, connection)
    assert (
        await client.patch(
            f"{PREFIX}/users/me", headers=headers, json={"nickname": first["nickname"]}
        )
    ).status_code == 409
    assert (await client.get(f"{PREFIX}/users/me", headers=headers)).status_code == 200


async def test_sensitive_validation_and_response_headers(client_db):
    client, _ = client_db
    response = await client.post(
        f"{PREFIX}/auth/signup", json={"email": "bad", "password": "secret"}
    )
    assert response.status_code == 422
    assert "secret" not in response.text
    assert response.headers["cache-control"] == "no-store"
    assert len(response.headers["x-request-id"]) == 32
    assert response.headers["x-content-type-options"] == "nosniff"


async def test_feed_and_likes(client_db):
    client, connection = client_db
    _, _, _, admin = await account(client, connection, admin=True)
    _, _, _, headers = await account(client, connection)
    artist = (
        await client.post(
            f"{PREFIX}/artists",
            headers=admin,
            json={"name": "Feed Artist", "slug": uuid4().hex},
        )
    ).json()
    post = (
        await client.post(
            f"{PREFIX}/posts",
            headers=headers,
            json={"artist_id": artist["id"], "title": "Feed", "content": "Hello"},
        )
    ).json()
    assert (await client.get(f"{PREFIX}/users/me/feed", headers=headers)).json()[
        "total"
    ] == 0
    await client.put(f"{PREFIX}/artists/{artist['id']}/follow", headers=headers)
    await client.put(f"{PREFIX}/posts/{post['id']}/like", headers=headers)
    feed = (await client.get(f"{PREFIX}/users/me/feed", headers=headers)).json()
    likes = (await client.get(f"{PREFIX}/users/me/likes", headers=headers)).json()
    assert feed["total"] == likes["total"] == 1
    assert feed["items"][0]["id"] == likes["items"][0]["id"] == post["id"]
    await client.delete(f"{PREFIX}/posts/{post['id']}/like", headers=headers)
    assert (await client.get(f"{PREFIX}/users/me/likes", headers=headers)).json()[
        "total"
    ] == 0


async def test_expired_session_blocks_access_and_refresh(client_db):
    client, connection = client_db
    user, _, tokens, headers = await account(client, connection)
    await connection.execute(
        update(AuthSession)
        .where(AuthSession.user_id == user["id"])
        .values(expires_at=datetime.now(timezone.utc) - timedelta(seconds=1))
    )
    assert (await client.get(f"{PREFIX}/users/me", headers=headers)).status_code == 401
    assert (
        await client.post(
            f"{PREFIX}/auth/refresh", json={"refresh_token": tokens["refresh_token"]}
        )
    ).status_code == 401
