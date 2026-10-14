import asyncio
from logging.config import fileConfig

from alembic import context
from sqlalchemy import pool
from sqlalchemy.ext.asyncio import async_engine_from_config

from app import models
from app.core.config import settings
from app.db.base import Base


# Alembic 설정 객체
config = context.config


# .env에 있는 DATABASE_URL을 Alembic에서도 사용한다.
#
# % 문자가 DB 비밀번호 등에 포함될 경우
# ConfigParser interpolation 문제를 방지한다.
config.set_main_option(
    "sqlalchemy.url",
    settings.DATABASE_URL.replace("%", "%%"),
)


# alembic.ini의 logging 설정 적용
if config.config_file_name is not None:
    fileConfig(config.config_file_name)


# SQLAlchemy ORM 모델들의 Metadata
target_metadata = Base.metadata


def run_migrations_offline() -> None:
    """
    실제 DB 연결 없이 SQL Migration을 생성하는 모드.
    """

    url = config.get_main_option("sqlalchemy.url")

    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
    )

    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection) -> None:
    """
    DB Connection을 이용해 Migration 실행.
    """

    context.configure(
        connection=connection,
        target_metadata=target_metadata,
        compare_type=True,
    )

    with context.begin_transaction():
        context.run_migrations()


async def run_async_migrations() -> None:
    """
    SQLAlchemy AsyncEngine을 이용해 Migration 실행.
    """

    connectable = async_engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    async with connectable.connect() as connection:
        await connection.run_sync(do_run_migrations)

    await connectable.dispose()


def run_migrations_online() -> None:
    """
    실제 PostgreSQL에 연결해서 Migration을 수행한다.
    """

    asyncio.run(run_async_migrations())


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()