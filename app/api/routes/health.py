from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db

router = APIRouter()


@router.get("")
async def health_check():
    """
    FastAPI 애플리케이션 상태 확인.
    """

    return {
        "status": "ok",
        "service": "STAGE API",
    }


@router.get("/db")
async def database_health_check(
    db: AsyncSession = Depends(get_db),
):
    """
    PostgreSQL 연결 상태 확인.
    """

    try:
        await db.execute(text("SELECT 1"))

        return {
            "status": "ok",
            "database": "connected",
        }

    except SQLAlchemyError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database connection failed.",
        ) from exc
