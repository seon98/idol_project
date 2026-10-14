from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Response
from sqlalchemy import delete
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.api.dependencies import CurrentUser
from app.core.security import hash_password, verify_password
from app.db.session import get_db
from app.models.auth_session import AuthSession
from app.models.user import User
from app.schemas.user import (
    AccountDeactivate,
    PasswordChange,
    PublicProfile,
    UserProfile,
    UserUpdate,
)

router = APIRouter()


@router.get("/me", response_model=UserProfile)
async def me(user: CurrentUser):
    return user


@router.patch("/me", response_model=UserProfile)
async def update_me(
    data: UserUpdate, user: CurrentUser, db: Annotated[AsyncSession, Depends(get_db)]
):
    for key, value in data.model_dump(exclude_unset=True).items():
        setattr(
            user,
            key,
            str(value)
            if key == "avatar_url" and value
            else ("" if key == "avatar_url" else value),
        )
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(409, "이미 사용 중인 닉네임입니다.") from exc
    await db.refresh(user)
    return user


@router.post("/me/password", status_code=204)
async def change_password(
    data: PasswordChange,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
):
    if not await run_in_threadpool(
        verify_password, data.current_password, user.password_hash
    ):
        raise HTTPException(400, "현재 비밀번호가 올바르지 않습니다.")
    user.password_hash = await run_in_threadpool(hash_password, data.new_password)
    await db.execute(delete(AuthSession).where(AuthSession.user_id == user.id))
    await db.commit()
    return Response(status_code=204)


@router.delete("/me", status_code=204)
async def deactivate_me(
    data: AccountDeactivate,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
):
    if not await run_in_threadpool(
        verify_password, data.current_password, user.password_hash
    ):
        raise HTTPException(400, "현재 비밀번호가 올바르지 않습니다.")
    user.is_active = False
    await db.execute(delete(AuthSession).where(AuthSession.user_id == user.id))
    await db.commit()
    return Response(status_code=204)


@router.get("/{user_id}", response_model=PublicProfile)
async def public_profile(
    user_id: Annotated[int, Path(gt=0, le=9223372036854775807)],
    db: Annotated[AsyncSession, Depends(get_db)],
):
    user = await db.get(User, user_id)
    if user is None or not user.is_active:
        raise HTTPException(404, "사용자를 찾을 수 없습니다.")
    return user
