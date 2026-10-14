from datetime import datetime, timezone
from typing import Literal, Optional

from fastapi import APIRouter, HTTPException, Response
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert

from app.api.dependencies import CurrentUser
from app.api.routes.community import DB, ID, Limit, Offset
from app.models.community import Artist, Post
from app.models.experiences import LoungeMember, PassportEntry
from app.models.features import ArtistEvent, Media, PostImage
from app.schemas.community import PostImageResponse
from app.schemas.experiences import (
    LoungePage,
    LoungeResponse,
    PassportCreate,
    PassportPage,
    PassportResponse,
    PassportUpdate,
)
from app.services.community import get_or_404, save
from app.services.features import media_response

router = APIRouter(tags=["Concert experiences"])


async def concert(db, event_id):
    event = await get_or_404(db, ArtistEvent, event_id)
    if event.kind != "concert":
        raise HTTPException(422, "공연 일정에만 라운지와 패스포트를 만들 수 있습니다.")
    return event


async def lounge_page(db, query, limit, offset):
    total = await db.scalar(select(func.count()).select_from(query.subquery()))
    members = (
        select(func.count())
        .select_from(LoungeMember)
        .where(LoungeMember.event_id == ArtistEvent.id)
        .correlate(ArtistEvent)
        .scalar_subquery()
    )
    posts = (
        select(func.count())
        .select_from(Post)
        .where(Post.event_id == ArtistEvent.id, Post.is_hidden.is_(False))
        .correlate(ArtistEvent)
        .scalar_subquery()
    )
    rows = (
        await db.execute(
            query.add_columns(Artist.name, members, posts)
            .join(Artist, Artist.id == ArtistEvent.artist_id)
            .order_by(ArtistEvent.starts_at.desc(), ArtistEvent.id.desc())
            .limit(limit)
            .offset(offset)
        )
    ).all()
    return LoungePage(
        items=[
            LoungeResponse.model_validate(r[0]).model_copy(
                update={"artist_name": r[1], "member_count": r[2], "post_count": r[3]}
            )
            for r in rows
        ],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get("/lounges", response_model=LoungePage)
async def lounges(
    db: DB,
    limit: Limit = 20,
    offset: Offset = 0,
    period: Optional[Literal["upcoming", "past"]] = None,
):
    query = select(ArtistEvent).where(ArtistEvent.kind == "concert")
    if period == "upcoming":
        query = query.where(ArtistEvent.starts_at > datetime.now(timezone.utc))
    elif period == "past":
        query = query.where(ArtistEvent.starts_at <= datetime.now(timezone.utc))
    return await lounge_page(db, query, limit, offset)


@router.get("/users/me/lounges", response_model=LoungePage)
async def my_lounges(user: CurrentUser, db: DB, limit: Limit = 20, offset: Offset = 0):
    return await lounge_page(
        db,
        select(ArtistEvent)
        .join(LoungeMember)
        .where(LoungeMember.user_id == user.id, ArtistEvent.kind == "concert"),
        limit,
        offset,
    )


@router.get("/lounges/{event_id}", response_model=LoungeResponse)
async def lounge(event_id: ID, db: DB):
    await concert(db, event_id)
    page = await lounge_page(
        db, select(ArtistEvent).where(ArtistEvent.id == event_id), 1, 0
    )
    return page.items[0]


@router.put("/lounges/{event_id}/join", status_code=204)
async def join(event_id: ID, user: CurrentUser, db: DB):
    await concert(db, event_id)
    await db.execute(
        insert(LoungeMember)
        .values(event_id=event_id, user_id=user.id)
        .on_conflict_do_nothing()
    )
    await db.commit()
    return Response(status_code=204)


@router.delete("/lounges/{event_id}/join", status_code=204)
async def leave(event_id: ID, user: CurrentUser, db: DB):
    await concert(db, event_id)
    await db.execute(
        delete(LoungeMember).where(
            LoungeMember.event_id == event_id, LoungeMember.user_id == user.id
        )
    )
    await db.commit()
    return Response(status_code=204)


async def own_entry(db, entry_id, user):
    entry = await db.scalar(
        select(PassportEntry).where(
            PassportEntry.id == entry_id, PassportEntry.user_id == user.id
        )
    )
    if entry is None:
        raise HTTPException(404, "공연 기록을 찾을 수 없습니다.")
    return entry


async def check_cover(db, cover_id, user):
    if cover_id:
        media = await db.scalar(
            select(Media).where(Media.id == cover_id).with_for_update()
        )
        if media is None:
            raise HTTPException(422, "사진을 찾을 수 없습니다.")
        if media.owner_id != user.id:
            raise HTTPException(403, "직접 업로드한 사진만 사용할 수 있습니다.")
        if media.visibility == "public":
            if await db.scalar(
                select(PostImage.post_id).where(PostImage.media_id == cover_id).limit(1)
            ):
                raise HTTPException(
                    422,
                    "게시글에 공개된 사진입니다. 비공개 사진을 새로 업로드해주세요.",
                )
            media.visibility = "private"


async def passport_items(db, entries):
    ids = [e.cover_id for e in entries if e.cover_id]
    images = (
        {
            m.id: m
            for m in (await db.scalars(select(Media).where(Media.id.in_(ids)))).all()
        }
        if ids
        else {}
    )
    return [
        PassportResponse.model_validate(e).model_copy(
            update={
                "cover": PostImageResponse.model_validate(
                    media_response(images[e.cover_id])
                )
                if e.cover_id in images
                else None
            }
        )
        for e in entries
    ]


@router.get("/users/me/passport", response_model=PassportPage)
async def passport(user: CurrentUser, db: DB, limit: Limit = 20, offset: Offset = 0):
    query = select(PassportEntry).where(PassportEntry.user_id == user.id)
    total = await db.scalar(select(func.count()).select_from(query.subquery()))
    entries = (
        await db.scalars(
            query.order_by(PassportEntry.performed_at.desc(), PassportEntry.id.desc())
            .limit(limit)
            .offset(offset)
        )
    ).all()
    return PassportPage(
        items=await passport_items(db, entries), total=total, limit=limit, offset=offset
    )


@router.post("/users/me/passport", response_model=PassportResponse, status_code=201)
async def create_passport(data: PassportCreate, user: CurrentUser, db: DB):
    event = await concert(db, data.event_id)
    if event.starts_at > datetime.now(timezone.utc):
        raise HTTPException(422, "공연 시작 이후에 추억을 기록할 수 있습니다.")
    await check_cover(db, data.cover_id, user)
    artist = await db.get(Artist, event.artist_id)
    entry = PassportEntry(
        user_id=user.id,
        title=event.title,
        artist_name=artist.name,
        location=event.location,
        performed_at=event.starts_at,
        **data.model_dump(),
    )
    await save(db, entry)
    return (await passport_items(db, [entry]))[0]


@router.get("/users/me/passport/{entry_id}", response_model=PassportResponse)
async def read_passport(entry_id: ID, user: CurrentUser, db: DB):
    return (await passport_items(db, [await own_entry(db, entry_id, user)]))[0]


@router.put("/users/me/passport/{entry_id}", response_model=PassportResponse)
async def update_passport(
    entry_id: ID, data: PassportUpdate, user: CurrentUser, db: DB
):
    entry = await own_entry(db, entry_id, user)
    await check_cover(db, data.cover_id, user)
    for key, value in data.model_dump().items():
        setattr(entry, key, value)
    await save(db, entry)
    return (await passport_items(db, [entry]))[0]


@router.delete("/users/me/passport/{entry_id}", status_code=204)
async def delete_passport(entry_id: ID, user: CurrentUser, db: DB):
    await db.delete(await own_entry(db, entry_id, user))
    await db.commit()
    return Response(status_code=204)
