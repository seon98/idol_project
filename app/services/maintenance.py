from datetime import datetime, timedelta, timezone
from pathlib import Path

from sqlalchemy import delete, func, literal, select, union
from sqlalchemy.dialects.postgresql import insert

from app.core.config import settings
from app.models.community import ArtistFollow
from app.models.experiences import PassportEntry
from app.models.features import (
    ArtistEvent,
    EventBookmark,
    Media,
    Notification,
    PostImage,
)
from app.models.operations import AccountToken
from app.models.user import User


async def cleanup_media(db, apply=False):
    cutoff = datetime.now(timezone.utc) - timedelta(hours=24)
    candidates = (
        await db.scalars(
            select(Media)
            .where(
                Media.created_at < cutoff,
                ~select(PostImage.media_id)
                .where(PostImage.media_id == Media.id)
                .exists(),
                ~select(PassportEntry.id)
                .where(PassportEntry.cover_id == Media.id)
                .exists(),
            )
            .with_for_update(skip_locked=True)
        )
    ).all()
    removable = []
    for media in candidates:
        # Recheck after taking the lock, so concurrent post attachment cannot race deletion.
        used = await db.scalar(
            select(PostImage.post_id).where(PostImage.media_id == media.id).limit(1)
        )
        passport = await db.scalar(
            select(PassportEntry.id).where(PassportEntry.cover_id == media.id).limit(1)
        )
        if used is None and passport is None:
            removable.append(media)
    if apply:
        for media in removable:
            await db.delete(media)
        await db.commit()
        for media in removable:
            (Path(settings.MEDIA_ROOT) / f"{media.id}.webp").unlink(missing_ok=True)
    else:
        await db.rollback()
    return len(removable)


async def reminders(db):
    now = datetime.now(timezone.utc)
    followed = select(ArtistEvent.id.label("event_id"), ArtistFollow.user_id).join(
        ArtistFollow, ArtistFollow.artist_id == ArtistEvent.artist_id
    )
    saved = select(EventBookmark.event_id, EventBookmark.user_id)
    audience = union(followed, saved).subquery()
    month = func.to_char(func.timezone("Asia/Seoul", ArtistEvent.starts_at), "YYYY-MM")
    recipients = (
        select(
            User.id,
            ArtistEvent.id,
            literal("reminder"),
            func.concat("reminder:", ArtistEvent.id, ":24h"),
            func.left(func.concat("다가오는 일정: ", ArtistEvent.title), 200),
            literal("관심 있는 일정이 24시간 안에 시작됩니다."),
            func.concat("/calendar?event=", ArtistEvent.id, "&month=", month),
        )
        .select_from(User)
        .join(audience, audience.c.user_id == User.id)
        .join(ArtistEvent, ArtistEvent.id == audience.c.event_id)
        .where(
            User.is_active.is_(True),
            User.is_suspended.is_(False),
            ArtistEvent.starts_at > now,
            ArtistEvent.starts_at <= now + timedelta(hours=24),
        )
    )
    result = await db.execute(
        insert(Notification)
        .from_select(
            ["user_id", "schedule_id", "kind", "event_key", "title", "message", "href"],
            recipients,
        )
        .on_conflict_do_nothing()
        .returning(Notification.id)
    )
    count = len(result.all())
    await db.commit()
    return count


async def cleanup_tokens(db):
    await db.execute(
        delete(AccountToken).where(
            AccountToken.expires_at <= datetime.now(timezone.utc)
        )
    )
