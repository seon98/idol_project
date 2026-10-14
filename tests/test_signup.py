"""Signup integration tests against PostgreSQL; all inserted rows are rolled back."""

from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import verify_password
from app.models.user import User
from app.schemas.user import UserCreate
from app.services.auth import DuplicateUserError, create_user


def signup_payload():
    token = uuid4().hex
    return {
        "email": f"signup-{token}@example.com",
        "password": "Signup-test-password-123!",
        "nickname": f"test-{token}",
    }


SIGNUP_URL = f"{settings.API_V1_PREFIX}/auth/signup"
pytestmark = pytest.mark.anyio


async def test_signup_persists_secure_user(client_db):
    client, connection = client_db
    payload = signup_payload()
    payload["nickname"] = f"  {payload['nickname']}  "
    response = await client.post(SIGNUP_URL, json=payload)

    assert response.status_code == 201, response.text
    body = response.json()
    assert set(body) == {"id", "email", "nickname", "role", "is_active", "created_at"}
    assert body["id"] > 0
    assert body["email"] == payload["email"]
    assert body["nickname"] == payload["nickname"].strip()
    assert body["role"] == "USER"
    assert body["is_active"] is True
    assert body["created_at"]
    assert payload["password"] not in response.text

    row = (
        (await connection.execute(select(User.__table__).where(User.id == body["id"])))
        .mappings()
        .one()
    )
    assert row["email"] == payload["email"]
    assert row["password_hash"].startswith("$argon2id$")
    assert row["password_hash"] != payload["password"]
    assert verify_password(payload["password"], row["password_hash"])
    assert not verify_password("wrong-password", row["password_hash"])


@pytest.mark.parametrize("duplicate_field", ["email", "nickname"])
async def test_duplicate_signup_returns_conflict(client_db, duplicate_field):
    client, connection = client_db
    first = signup_payload()
    assert (await client.post(SIGNUP_URL, json=first)).status_code == 201
    duplicate = signup_payload()
    duplicate[duplicate_field] = first[duplicate_field]

    response = await client.post(SIGNUP_URL, json=duplicate)
    assert response.status_code == 409, response.text
    expected_detail = {
        "email": "이미 사용 중인 이메일입니다.",
        "nickname": "이미 사용 중인 닉네임입니다.",
    }
    assert response.json()["detail"] == expected_detail[duplicate_field]
    count = await connection.scalar(
        select(func.count())
        .select_from(User)
        .where(getattr(User, duplicate_field) == first[duplicate_field])
    )
    assert count == 1


@pytest.mark.parametrize(
    "field,value",
    [
        ("email", "invalid-email"),
        ("password", "short"),
        ("password", "x" * 129),
        ("nickname", "a"),
        ("nickname", " a "),
        ("nickname", "   "),
        ("nickname", "x" * 51),
    ],
)
async def test_invalid_signup_returns_validation_error(client_db, field, value):
    client, connection = client_db
    before = await connection.scalar(select(func.count()).select_from(User))
    payload = signup_payload()
    payload[field] = value

    response = await client.post(SIGNUP_URL, json=payload)
    assert response.status_code == 422, response.text
    assert any(error["loc"] == ["body", field] for error in response.json()["detail"])
    after = await connection.scalar(select(func.count()).select_from(User))
    assert after == before


async def test_database_uniqueness_race_rolls_back():
    """A conflicting insert can still occur after both preliminary reads pass."""
    session = MagicMock(spec=AsyncSession)
    empty_result = MagicMock()
    empty_result.scalar_one_or_none.return_value = None
    session.execute = AsyncMock(return_value=empty_result)
    session.commit = AsyncMock(
        side_effect=IntegrityError(
            "INSERT INTO users", {}, Exception("unique conflict")
        )
    )
    session.rollback = AsyncMock()
    session.refresh = AsyncMock()

    with pytest.raises(DuplicateUserError):
        await create_user(session, UserCreate(**signup_payload()))

    assert session.execute.await_count == 2
    session.rollback.assert_awaited_once()
    session.refresh.assert_not_awaited()
