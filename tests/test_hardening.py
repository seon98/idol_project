from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import delete, select, update

from app.core.config import settings
from app.models.auth_throttle import AuthThrottle
from tests.test_platform import PREFIX, account

pytestmark = pytest.mark.anyio


async def test_auth_request_limits_expire_and_hide_clients(client_db, monkeypatch):
    client, connection = client_db
    _, data, _, _ = await account(client, connection)
    await connection.execute(delete(AuthThrottle))
    monkeypatch.setattr(settings, "AUTH_LOGIN_LIMIT", 2)
    body = {"email": data["email"], "password": "wrong-password"}
    assert (await client.post(f"{PREFIX}/auth/login", json=body)).status_code == 401
    assert (await client.post(f"{PREFIX}/auth/login", json=body)).status_code == 401
    blocked = await client.post(f"{PREFIX}/auth/login", json=body)
    assert blocked.status_code == 429 and int(blocked.headers["Retry-After"]) > 0
    assert "password" not in blocked.text and "127.0.0.1" not in blocked.text
    row = (
        await connection.execute(select(AuthThrottle.key, AuthThrottle.attempts))
    ).one()
    assert len(row[0]) == 64 and row[1] == 2
    await connection.execute(
        update(AuthThrottle).values(
            expires_at=datetime.now(timezone.utc) - timedelta(seconds=1)
        )
    )
    assert (await client.post(f"{PREFIX}/auth/login", json=body)).status_code == 401
    assert (await connection.execute(select(AuthThrottle.attempts))).scalar_one() == 1


async def test_signup_and_refresh_have_separate_limits(client_db, monkeypatch):
    client, connection = client_db
    monkeypatch.setattr(settings, "AUTH_SIGNUP_LIMIT", 1)
    monkeypatch.setattr(settings, "AUTH_REFRESH_LIMIT", 1)
    _, data, _, _ = await account(client, connection)
    assert (await client.post(f"{PREFIX}/auth/signup", json=data)).status_code == 429
    token = {"refresh_token": "invalid-but-long-enough-refresh-token"}
    assert (await client.post(f"{PREFIX}/auth/refresh", json=token)).status_code == 401
    assert (await client.post(f"{PREFIX}/auth/refresh", json=token)).status_code == 429


async def test_admin_counts_permissions_and_security_headers(client_db):
    client, connection = client_db
    _, _, _, member = await account(client, connection)
    _, _, _, admin = await account(client, connection, admin=True)
    assert (await client.get(f"{PREFIX}/admin/overview")).status_code == 401
    assert (
        await client.get(f"{PREFIX}/admin/overview", headers=member)
    ).status_code == 403
    response = await client.get(f"{PREFIX}/admin/overview", headers=admin)
    assert response.status_code == 200, response.text
    assert response.json()["active_users"] >= 2
    assert all(isinstance(v, int) and v >= 0 for v in response.json().values())
    assert response.headers["Cache-Control"] == "no-store"
    assert response.headers["X-Frame-Options"] == "DENY"
    assert response.headers["Referrer-Policy"] == "strict-origin-when-cross-origin"
    assert "camera=()" in response.headers["Permissions-Policy"]
