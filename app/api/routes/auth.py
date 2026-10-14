from typing import Annotated

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Request,
    Response,
    status,
)
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.api.dependencies import CurrentUser, unauthorized
from app.core.config import settings
from app.core.security import hash_password, verify_password
from app.db.session import get_db
from app.models.auth_session import AuthSession
from app.models.user import User
from app.schemas.user import (
    RefreshRequest,
    TokenResponse,
    UserCreate,
    UserLogin,
    UserResponse,
)
from app.services.auth import (
    DuplicateEmailError,
    DuplicateNicknameError,
    DuplicateUserError,
    create_user,
)
from app.services.sessions import rotate_session, start_session
from app.services.throttle import auth_limit

router = APIRouter()


@router.post(
    "/signup",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
)
async def signup(
    user_data: UserCreate,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> UserResponse:
    """
    STAGE 회원가입 API.
    """

    await auth_limit(
        db, request, "signup", settings.AUTH_SIGNUP_LIMIT, settings.AUTH_WINDOW_SECONDS
    )
    try:
        user = await create_user(
            db=db,
            user_data=user_data,
        )

    except DuplicateEmailError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="이미 사용 중인 이메일입니다.",
        ) from exc

    except DuplicateNicknameError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="이미 사용 중인 닉네임입니다.",
        ) from exc

    except DuplicateUserError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="이미 존재하는 사용자 정보입니다.",
        ) from exc

    return UserResponse.model_validate(user)


# Unknown users also pay the password verification cost.
_DUMMY_HASH = hash_password("dummy-password-never-used-for-login")


@router.post("/login", response_model=TokenResponse)
async def login(
    data: UserLogin, request: Request, db: Annotated[AsyncSession, Depends(get_db)]
) -> TokenResponse:
    await auth_limit(
        db, request, "login", settings.AUTH_LOGIN_LIMIT, settings.AUTH_WINDOW_SECONDS
    )
    user = await db.scalar(select(User).where(User.email == str(data.email)))
    valid = await run_in_threadpool(
        verify_password, data.password, user.password_hash if user else _DUMMY_HASH
    )
    if user is None or not valid or not user.is_active or user.is_suspended:
        raise unauthorized()
    return await start_session(db, user)


@router.post("/refresh", response_model=TokenResponse)
async def refresh(
    data: RefreshRequest, request: Request, db: Annotated[AsyncSession, Depends(get_db)]
):
    await auth_limit(
        db,
        request,
        "refresh",
        settings.AUTH_REFRESH_LIMIT,
        settings.AUTH_WINDOW_SECONDS,
    )
    return await rotate_session(db, data.refresh_token)


@router.post("/logout", status_code=204)
async def logout(user: CurrentUser, db: Annotated[AsyncSession, Depends(get_db)]):
    """Log out all devices and immediately revoke their access and refresh tokens."""
    await db.execute(delete(AuthSession).where(AuthSession.user_id == user.id))
    await db.commit()
    return Response(status_code=204)
