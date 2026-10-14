from typing import Optional

from fastapi import HTTPException
from sqlalchemy import delete, literal, select
from sqlalchemy.dialects.postgresql import insert

from app.core.config import settings
from app.models.community import ArtistFollow, Post
from app.models.features import Media, Notification, PostImage
from app.models.user import User
from app.schemas.community import PostImageResponse


def media_response(media):
    return {
        "id": media.id,
        "visibility": media.visibility,
        "width": media.width,
        "height": media.height,
        "url": f"{settings.API_V1_PREFIX}/media/{media.id}",
    }


async def attach_images(db, post: Post, ids: Optional[list[str]], user):
    if ids is None:
        return
    if ids:
        images = (
            await db.scalars(select(Media).where(Media.id.in_(ids)).with_for_update())
        ).all()
        existing = set(
            await db.scalars(
                select(PostImage.media_id).where(PostImage.post_id == post.id)
            )
        )
        if any(image.visibility != "public" for image in images):
            raise HTTPException(422, "비공개 사진은 공개 게시글에 첨부할 수 없습니다.")
        if len(images) != len(ids):
            raise HTTPException(422, "존재하지 않는 사진이 있습니다.")
        if any(
            image.owner_id != user.id and image.id not in existing for image in images
        ):
            raise HTTPException(403, "직접 업로드한 사진만 첨부할 수 있습니다.")
    await db.execute(delete(PostImage).where(PostImage.post_id == post.id))
    db.add_all(
        [
            PostImage(post_id=post.id, media_id=media_id, position=i)
            for i, media_id in enumerate(ids)
        ]
    )


async def image_map(db, post_ids):
    if not post_ids:
        return {}
    rows = (
        await db.execute(
            select(PostImage.post_id, Media)
            .join(Media, Media.id == PostImage.media_id)
            .where(PostImage.post_id.in_(post_ids))
            .order_by(PostImage.position)
        )
    ).all()
    result = {}
    for post_id, media in rows:
        result.setdefault(post_id, []).append(
            PostImageResponse.model_validate(media_response(media))
        )
    return result


async def notify_artist(
    db,
    artist_id,
    actor_id,
    kind,
    event_key,
    title,
    message,
    href,
    post_id=None,
    schedule_id=None,
):
    recipients = (
        select(
            User.id,
            literal(actor_id),
            literal(kind),
            literal(event_key),
            literal(title[:200]),
            literal(message[:300]),
            literal(href),
            literal(post_id),
            literal(schedule_id),
        )
        .join(ArtistFollow, ArtistFollow.user_id == User.id)
        .where(
            ArtistFollow.artist_id == artist_id,
            User.is_active.is_(True),
            User.id != actor_id,
        )
    )
    await db.execute(
        insert(Notification)
        .from_select(
            [
                "user_id",
                "actor_id",
                "kind",
                "event_key",
                "title",
                "message",
                "href",
                "post_id",
                "schedule_id",
            ],
            recipients,
        )
        .on_conflict_do_nothing()
    )


async def notify_comment(db, post, comment, actor):
    if post.author_id != actor.id:
        db.add(
            Notification(
                user_id=post.author_id,
                actor_id=actor.id,
                kind="comment",
                event_key=f"comment:{comment.id}",
                title="내 이야기에 새로운 댓글이 달렸어요",
                message=f"{actor.nickname}: {comment.content}"[:300],
                href=f"/posts/{post.id}#comments",
                post_id=post.id,
                comment_id=comment.id,
            )
        )
