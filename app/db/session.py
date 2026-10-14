from collections.abc import AsyncGenerator

from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import settings

# PostgreSQL과 연결되는 비동기 Engine
engine = create_async_engine(
    settings.DATABASE_URL,
    echo=False,
    hide_parameters=True,
    pool_pre_ping=True,
)


# 요청마다 사용할 AsyncSession 생성기
AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """
    FastAPI 요청마다 DB Session을 생성하고,
    요청 처리가 끝나면 자동으로 Session을 종료한다.
    """

    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()
