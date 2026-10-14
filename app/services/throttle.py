import hmac
import math
from datetime import datetime, timedelta, timezone
from hashlib import sha256

from fastapi import HTTPException
from sqlalchemy import case, or_, select
from sqlalchemy.dialects.postgresql import insert

from app.core.config import settings
from app.models.auth_throttle import AuthThrottle


async def auth_limit(db, request, scope, limit, window):
    # Trust Request.client only: proxy forwarding must be configured at the server.
    client = request.client.host if request.client else "unknown"
    key = hmac.new(
        settings.JWT_SECRET_KEY.get_secret_value().encode(),
        f"{scope}:{client}".encode(),
        sha256,
    ).hexdigest()
    now = datetime.now(timezone.utc)
    expired = AuthThrottle.expires_at <= now
    statement = insert(AuthThrottle).values(
        key=key, attempts=1, expires_at=now + timedelta(seconds=window)
    )
    statement = statement.on_conflict_do_update(
        index_elements=[AuthThrottle.key],
        set_={
            "attempts": case((expired, 1), else_=AuthThrottle.attempts + 1),
            "expires_at": case(
                (expired, statement.excluded.expires_at), else_=AuthThrottle.expires_at
            ),
        },
        where=or_(expired, AuthThrottle.attempts < limit),
    ).returning(AuthThrottle.key)
    allowed = await db.scalar(statement)
    if allowed:
        # Failed auth requests still count; PostgreSQL makes this atomic across workers.
        await db.commit()
        return
    expiry = await db.scalar(
        select(AuthThrottle.expires_at).where(AuthThrottle.key == key)
    )
    await db.rollback()
    retry = max(1, math.ceil((expiry - now).total_seconds())) if expiry else window
    raise HTTPException(
        429,
        "요청이 너무 많습니다. 잠시 후 다시 시도해주세요.",
        headers={"Retry-After": str(retry)},
    )
