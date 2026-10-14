from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.core.security import hash_password
from app.models.user import User
from app.schemas.user import UserCreate


class DuplicateEmailError(Exception):
    """
    이미 사용 중인 이메일일 때 발생한다.
    """

    pass


class DuplicateNicknameError(Exception):
    """
    이미 사용 중인 닉네임일 때 발생한다.
    """

    pass


class DuplicateUserError(Exception):
    """
    DB 저장 순간 Unique Constraint 충돌이 발생한 경우.
    """

    pass


async def create_user(
    db: AsyncSession,
    user_data: UserCreate,
) -> User:
    """
    신규 사용자를 생성한다.

    1. 이메일 중복 확인
    2. 닉네임 중복 확인
    3. 비밀번호 Hashing
    4. User 생성
    5. DB 저장
    """

    # 이메일 중복 확인
    email_result = await db.execute(
        select(User).where(
            User.email == user_data.email,
        )
    )

    if email_result.scalar_one_or_none() is not None:
        raise DuplicateEmailError

    # 닉네임 중복 확인
    nickname_result = await db.execute(
        select(User).where(
            User.nickname == user_data.nickname,
        )
    )

    if nickname_result.scalar_one_or_none() is not None:
        raise DuplicateNicknameError

    # 평문 비밀번호를 Argon2 Hash로 변환한다.
    hashed_password = await run_in_threadpool(
        hash_password,
        user_data.password,
    )

    user = User(
        email=str(user_data.email),
        password_hash=hashed_password,
        nickname=user_data.nickname,
    )

    db.add(user)

    try:
        await db.commit()

    except IntegrityError as exc:
        # 동시에 같은 이메일/닉네임으로 가입 요청이 들어오는
        # Race Condition까지 DB Unique Constraint로 최종 방어한다.
        await db.rollback()

        raise DuplicateUserError from exc

    # INSERT 후 DB에서 생성된 ID, created_at 등을 다시 가져온다.
    await db.refresh(user)

    return user
