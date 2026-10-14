from datetime import timedelta, timezone
from typing import Annotated, Optional

from fastapi import APIRouter, HTTPException, Query, Response
from pydantic import AwareDatetime
from sqlalchemy import delete, exists, func, select
from sqlalchemy.dialects.postgresql import insert

from app.api.dependencies import CurrentUser
from app.api.routes.community import DB, ID, Limit, Offset, require_admin
from app.models.community import Artist, ArtistFollow
from app.models.features import ArtistEvent, EventBookmark
from app.schemas.features import EventCreate, EventPage, EventResponse
from app.services.community import get_or_404, save
from app.services.features import notify_artist

router = APIRouter(tags=["Calendar"])


async def event_page(db, query, limit, offset, user_id=None):
    total = await db.scalar(select(func.count()).select_from(query.subquery()))
    saved = (
        exists()
        .where(
            EventBookmark.event_id == ArtistEvent.id, EventBookmark.user_id == user_id
        )
        .correlate(ArtistEvent)
        if user_id
        else False
    )
    rows = (
        await db.execute(
            query.add_columns(Artist.name, saved)
            .join(Artist, Artist.id == ArtistEvent.artist_id)
            .order_by(ArtistEvent.starts_at, ArtistEvent.id)
            .limit(limit)
            .offset(offset)
        )
    ).all()
    return EventPage(
        items=[
            EventResponse.model_validate(row[0]).model_copy(
                update={"artist_name": row[1], "is_saved": bool(row[2])}
            )
            for row in rows
        ],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get("/events", response_model=EventPage)
async def list_events(
    db: DB,
    limit: Limit = 20,
    offset: Offset = 0,
    artist_id: Annotated[Optional[int], Query(gt=0, le=9223372036854775807)] = None,
    starts_after: Optional[AwareDatetime] = None,
    starts_before: Optional[AwareDatetime] = None,
):
    if starts_after and starts_before and starts_after >= starts_before:
        raise HTTPException(422, "조회 종료 시각은 시작 시각보다 늦어야 합니다.")
    query = select(ArtistEvent)
    if artist_id:
        query = query.where(ArtistEvent.artist_id == artist_id)
    if starts_after:
        query = query.where(ArtistEvent.starts_at >= starts_after)
    if starts_before:
        query = query.where(ArtistEvent.starts_at < starts_before)
    return await event_page(db, query, limit, offset)


@router.get("/users/me/events", response_model=EventPage)
async def my_events(
    user: CurrentUser,
    db: DB,
    limit: Limit = 20,
    offset: Offset = 0,
    saved_only: bool = False,
    starts_after: Optional[AwareDatetime] = None,
    starts_before: Optional[AwareDatetime] = None,
):
    if starts_after and starts_before and starts_after >= starts_before:
        raise HTTPException(422, "조회 종료 시각은 시작 시각보다 늦어야 합니다.")
    query = select(ArtistEvent)
    if saved_only:
        query = query.join(EventBookmark).where(EventBookmark.user_id == user.id)
    else:
        query = query.join(
            ArtistFollow, ArtistFollow.artist_id == ArtistEvent.artist_id
        ).where(ArtistFollow.user_id == user.id)
    if starts_after:
        query = query.where(ArtistEvent.starts_at >= starts_after)
    if starts_before:
        query = query.where(ArtistEvent.starts_at < starts_before)
    return await event_page(db, query, limit, offset, user.id)


@router.post("/events", response_model=EventResponse, status_code=201)
async def create_event(data: EventCreate, user: CurrentUser, db: DB):
    require_admin(user)
    artist = await get_or_404(db, Artist, data.artist_id)
    values = data.model_dump()
    values["link_url"] = str(data.link_url) if data.link_url else ""
    event = ArtistEvent(**values)
    db.add(event)
    await db.flush()
    await notify_artist(
        db,
        artist.id,
        user.id,
        "schedule",
        f"schedule:{event.id}",
        f"{artist.name}의 새로운 일정",
        event.title,
        f"/calendar?event={event.id}&month={event.starts_at.astimezone(timezone(timedelta(hours=9))).strftime('%Y-%m')}",
        schedule_id=event.id,
    )
    await save(db, event)
    return EventResponse.model_validate(event).model_copy(
        update={"artist_name": artist.name}
    )


@router.get("/events/{event_id}", response_model=EventResponse)
async def read_event(event_id: ID, db: DB):
    event = await get_or_404(db, ArtistEvent, event_id)
    artist = await db.get(Artist, event.artist_id)
    return EventResponse.model_validate(event).model_copy(
        update={"artist_name": artist.name}
    )


@router.put("/events/{event_id}", response_model=EventResponse)
async def update_event(event_id: ID, data: EventCreate, user: CurrentUser, db: DB):
    require_admin(user)
    event = await get_or_404(db, ArtistEvent, event_id)
    artist = await get_or_404(db, Artist, data.artist_id)
    for key, value in data.model_dump().items():
        setattr(
            event,
            key,
            str(value)
            if key == "link_url" and value
            else ("" if key == "link_url" else value),
        )
    await save(db, event)
    return EventResponse.model_validate(event).model_copy(
        update={"artist_name": artist.name}
    )


@router.delete("/events/{event_id}", status_code=204)
async def delete_event(event_id: ID, user: CurrentUser, db: DB):
    require_admin(user)
    event = await get_or_404(db, ArtistEvent, event_id)
    await db.delete(event)
    await db.commit()
    return Response(status_code=204)


@router.put("/events/{event_id}/save", status_code=204)
async def save_event(event_id: ID, user: CurrentUser, db: DB):
    await get_or_404(db, ArtistEvent, event_id)
    await db.execute(
        insert(EventBookmark)
        .values(event_id=event_id, user_id=user.id)
        .on_conflict_do_nothing()
    )
    await db.commit()
    return Response(status_code=204)


@router.delete("/events/{event_id}/save", status_code=204)
async def unsave_event(event_id: ID, user: CurrentUser, db: DB):
    await get_or_404(db, ArtistEvent, event_id)
    await db.execute(
        delete(EventBookmark).where(
            EventBookmark.event_id == event_id, EventBookmark.user_id == user.id
        )
    )
    await db.commit()
    return Response(status_code=204)
