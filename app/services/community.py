from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.community import Artist, ArtistFollow, Comment, Post, PostLike
from app.schemas.community import ArtistResponse, PostResponse
from app.services.features import image_map


async def get_or_404(db: AsyncSession, model, entity_id: int):
    entity = await db.get(model, entity_id)
    if entity is None:
        raise HTTPException(404, "요청한 데이터를 찾을 수 없습니다.")
    return entity


def require_owner(user, entity):
    if user.id != entity.author_id and user.role != "ADMIN":
        raise HTTPException(403, "작성자 또는 관리자만 변경할 수 있습니다.")


async def save(db: AsyncSession, entity):
    db.add(entity)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            409, "중복 데이터이거나 참조하는 데이터가 변경되었습니다."
        ) from exc
    await db.refresh(entity)
    return entity


async def post_response(db: AsyncSession, post: Post):
    result = PostResponse.model_validate(post)
    result.images = (await image_map(db, [post.id])).get(post.id, [])
    result.like_count = await db.scalar(
        select(func.count()).select_from(PostLike).where(PostLike.post_id == post.id)
    )
    result.comment_count = await db.scalar(
        select(func.count())
        .select_from(Comment)
        .where(Comment.post_id == post.id, Comment.is_hidden.is_(False))
    )
    return result


async def artist_response(db: AsyncSession, artist: Artist):
    result = ArtistResponse.model_validate(artist)
    result.follower_count = await db.scalar(
        select(func.count())
        .select_from(ArtistFollow)
        .where(ArtistFollow.artist_id == artist.id)
    )
    return result


async def post_items(db, query):
    likes = (
        select(func.count())
        .where(PostLike.post_id == Post.id)
        .correlate(Post)
        .scalar_subquery()
    )
    comments = (
        select(func.count())
        .where(Comment.post_id == Post.id, Comment.is_hidden.is_(False))
        .correlate(Post)
        .scalar_subquery()
    )
    rows = (await db.execute(query.add_columns(likes, comments))).all()
    images = await image_map(db, [row[0].id for row in rows])
    return [
        PostResponse.model_validate(row[0]).model_copy(
            update={
                "like_count": row[1],
                "comment_count": row[2],
                "images": images.get(row[0].id, []),
            }
        )
        for row in rows
    ]


async def artist_items(db, query):
    follows = (
        select(func.count())
        .where(ArtistFollow.artist_id == Artist.id)
        .correlate(Artist)
        .scalar_subquery()
    )
    rows = (await db.execute(query.add_columns(follows))).all()
    return [
        ArtistResponse.model_validate(row[0]).model_copy(
            update={"follower_count": row[1]}
        )
        for row in rows
    ]
