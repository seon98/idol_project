import secrets
from datetime import datetime, timedelta, timezone
from hashlib import sha256

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import EmailStr, Field
from sqlalchemy import delete, select
from starlette.concurrency import run_in_threadpool

from app.api.dependencies import CurrentUser
from app.api.routes.community import DB
from app.core.config import settings
from app.core.security import hash_password
from app.models.auth_session import AuthSession
from app.models.operations import AccountToken
from app.models.user import User
from app.schemas.community import Input
from app.services.account_mail import deliver
from app.services.throttle import auth_limit

router = APIRouter(tags=["Account recovery"])


class EmailRequest(Input):
    email: EmailStr


class TokenInput(Input):
    token: str = Field(min_length=32, max_length=200)


class ResetInput(TokenInput):
    new_password: str = Field(min_length=8, max_length=128)


def digest(token):
    return sha256(token.encode()).hexdigest()


async def issue(db, user, kind):
    await db.refresh(user, with_for_update=True)
    token = secrets.token_urlsafe(48)
    await db.execute(
        delete(AccountToken).where(
            AccountToken.user_id == user.id, AccountToken.kind == kind
        )
    )
    db.add(
        AccountToken(
            token_hash=digest(token),
            user_id=user.id,
            kind=kind,
            expires_at=datetime.now(timezone.utc) + timedelta(minutes=30),
        )
    )
    # Delivery errors abort before commit; no raw token is returned through the API.
    await run_in_threadpool(deliver, user.email, kind, token)
    await db.commit()


@router.post("/auth/password-reset/request", status_code=202)
async def request_reset(data: EmailRequest, db: DB, request: Request):
    await auth_limit(db, request, "reset-request", 10, 3600)
    if settings.EMAIL_BACKEND == "disabled":
        raise HTTPException(503, "이메일 발송 환경이 아직 설정되지 않았습니다.")
    user = await db.scalar(
        select(User).where(
            User.email == str(data.email),
            User.is_active.is_(True),
            User.is_suspended.is_(False),
        )
    )
    if user:
        try:
            await issue(db, user, "reset")
        except Exception:
            await db.rollback()
            # Keep public response uniform; do not reveal account existence on SMTP failure.
    return {"detail": "가입된 이메일이라면 비밀번호 재설정 안내를 보냈습니다."}


@router.post("/auth/password-reset/confirm", status_code=204)
async def reset(data: ResetInput, db: DB, request: Request):
    await auth_limit(db, request, "reset-confirm", 30, 300)
    token = await db.scalar(
        select(AccountToken)
        .where(
            AccountToken.token_hash == digest(data.token), AccountToken.kind == "reset"
        )
        .with_for_update()
    )
    if token is None or token.expires_at <= datetime.now(timezone.utc):
        raise HTTPException(400, "만료되었거나 이미 사용한 링크입니다.")
    user = await db.get(User, token.user_id, with_for_update=True)
    if not user.is_active or user.is_suspended:
        raise HTTPException(400, "이 링크를 사용할 수 없습니다.")
    user.password_hash = await run_in_threadpool(hash_password, data.new_password)
    await db.execute(delete(AuthSession).where(AuthSession.user_id == user.id))
    await db.execute(
        delete(AccountToken).where(
            AccountToken.user_id == user.id, AccountToken.kind == "reset"
        )
    )
    await db.commit()
    return Response(status_code=204)


@router.post("/auth/email-verification/request", status_code=202)
async def request_verification(user: CurrentUser, db: DB, request: Request):
    await auth_limit(db, request, f"verify:{user.id}", 3, 3600)
    if not user.email_verified:
        try:
            await issue(db, user, "verify")
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(
                503, "인증 메일을 보낼 수 없습니다. 잠시 후 다시 시도해주세요."
            ) from exc
    return {"detail": "이메일 인증 안내를 보냈습니다."}


@router.post("/auth/email-verification/confirm", status_code=204)
async def verify(data: TokenInput, db: DB, request: Request):
    await auth_limit(db, request, "verify-confirm", 30, 300)
    token = await db.scalar(
        select(AccountToken)
        .where(
            AccountToken.token_hash == digest(data.token), AccountToken.kind == "verify"
        )
        .with_for_update()
    )
    if token is None or token.expires_at <= datetime.now(timezone.utc):
        raise HTTPException(400, "만료되었거나 이미 사용한 링크입니다.")
    user = await db.get(User, token.user_id)
    if not user.is_active or user.is_suspended:
        raise HTTPException(400, "이 링크를 사용할 수 없습니다.")
    user.email_verified = True
    await db.delete(token)
    await db.commit()
    return Response(status_code=204)
