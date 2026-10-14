from datetime import datetime, timezone
from typing import Annotated, Optional

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import InvalidTokenError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import decode_access_token
from app.db.session import get_db
from app.models.auth_session import AuthSession
from app.models.user import User

bearer = HTTPBearer(auto_error=False)


def unauthorized() -> HTTPException:
    return HTTPException(
        401, "인증 정보가 올바르지 않습니다.", headers={"WWW-Authenticate": "Bearer"}
    )


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials, Depends(bearer)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> User:
    if credentials is None:
        raise unauthorized()
    try:
        claims = decode_access_token(credentials.credentials)
        user_id = int(claims["sub"])
        if user_id <= 0 or user_id > 9223372036854775807:
            raise ValueError
    except (InvalidTokenError, ValueError, KeyError, TypeError) as exc:
        raise unauthorized() from exc
    if not isinstance(claims["sid"], str) or len(claims["sid"]) != 32:
        raise unauthorized()
    session = await db.get(AuthSession, claims["sid"])
    if (
        session is None
        or session.user_id != user_id
        or session.expires_at <= datetime.now(timezone.utc)
    ):
        raise unauthorized()
    user = await db.get(User, user_id)
    if user is None or not user.is_active or user.is_suspended:
        raise unauthorized()
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


async def optional_user(
    credentials: Annotated[HTTPAuthorizationCredentials, Depends(bearer)],
    db: Annotated[AsyncSession, Depends(get_db)],
):
    return await get_current_user(credentials, db) if credentials else None


OptionalUser = Annotated[Optional[User], Depends(optional_user)]
