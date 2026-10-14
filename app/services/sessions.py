import secrets
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from uuid import uuid4

from sqlalchemy import select

from app.api.dependencies import unauthorized
from app.core.config import settings
from app.core.security import create_access_token
from app.models.auth_session import AuthSession
from app.models.user import User
from app.schemas.user import TokenResponse


def refresh_hash(token):
    return sha256(token.encode()).hexdigest()


def token_pair(session, refresh):
    return TokenResponse(
        access_token=create_access_token(session.user_id, session.id),
        refresh_token=refresh,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )


async def start_session(db, user):
    refresh = secrets.token_urlsafe(48)
    session = AuthSession(
        id=uuid4().hex,
        user_id=user.id,
        refresh_hash=refresh_hash(refresh),
        expires_at=datetime.now(timezone.utc)
        + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
    )
    db.add(session)
    await db.commit()
    return token_pair(session, refresh)


async def rotate_session(db, token):
    # Serialize competing refresh requests; each refresh credential is single-use.
    session = await db.scalar(
        select(AuthSession)
        .where(AuthSession.refresh_hash == refresh_hash(token))
        .with_for_update()
    )
    if session is None or session.expires_at <= datetime.now(timezone.utc):
        raise unauthorized()
    user = await db.get(User, session.user_id)
    if user is None or not user.is_active or user.is_suspended:
        raise unauthorized()
    refresh = secrets.token_urlsafe(48)
    session.refresh_hash = refresh_hash(refresh)
    await db.commit()
    return token_pair(session, refresh)
