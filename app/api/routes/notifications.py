from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Response
from sqlalchemy import func, or_, select, update

from app.api.dependencies import CurrentUser
from app.api.routes.community import DB, ID, Limit, Offset
from app.models.features import Notification
from app.models.operations import UserBlock
from app.schemas.features import NotificationPage, NotificationResponse

router = APIRouter(prefix="/notifications", tags=["Notifications"])


@router.get("", response_model=NotificationPage)
async def notifications(
    user: CurrentUser,
    db: DB,
    limit: Limit = 20,
    offset: Offset = 0,
    unread_only: bool = False,
):
    visible_actor = or_(
        Notification.actor_id.is_(None),
        Notification.actor_id.not_in(
            select(UserBlock.blocked_id).where(UserBlock.blocker_id == user.id)
        ),
    )
    query = select(Notification).where(Notification.user_id == user.id, visible_actor)
    unread = await db.scalar(
        select(func.count())
        .select_from(Notification)
        .where(
            Notification.user_id == user.id,
            Notification.read_at.is_(None),
            visible_actor,
        )
    )
    if unread_only:
        query = query.where(Notification.read_at.is_(None))
    total = await db.scalar(select(func.count()).select_from(query.subquery()))
    items = (
        await db.scalars(
            query.order_by(Notification.id.desc()).limit(limit).offset(offset)
        )
    ).all()
    return NotificationPage(
        items=items, total=total, unread_count=unread, limit=limit, offset=offset
    )


@router.put("/read-all", status_code=204)
async def read_all(user: CurrentUser, db: DB):
    await db.execute(
        update(Notification)
        .where(Notification.user_id == user.id, Notification.read_at.is_(None))
        .values(read_at=datetime.now(timezone.utc))
    )
    await db.commit()
    return Response(status_code=204)


@router.put("/{notification_id}/read", response_model=NotificationResponse)
async def read_notification(notification_id: ID, user: CurrentUser, db: DB):
    item = await db.scalar(
        select(Notification)
        .where(Notification.id == notification_id, Notification.user_id == user.id)
        .with_for_update()
    )
    if item is None:
        raise HTTPException(404, "알림을 찾을 수 없습니다.")
    if item.read_at is None:
        item.read_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(item)
    return item
