from fastapi import HTTPException
from sqlalchemy import select

from app.models.community import Post
from app.models.operations import UserBlock
from app.services.community import get_or_404


def visible(query, model, user=None):
    query = query.where(model.is_hidden.is_(False))
    if user:
        query = query.where(
            model.author_id.not_in(
                select(UserBlock.blocked_id).where(UserBlock.blocker_id == user.id)
            )
        )
    return query


async def visible_post(db, post_id, user=None):
    post = await get_or_404(db, Post, post_id)
    if post.is_hidden or (user and await db.get(UserBlock, (user.id, post.author_id))):
        raise HTTPException(404, "이 게시글을 볼 수 없습니다.")
    return post
