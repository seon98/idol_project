from typing import Annotated, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, Response
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import CurrentUser, OptionalUser
from app.db.session import get_db
from app.models.community import Artist, ArtistFollow, Comment, Post, PostLike
from app.models.experiences import LoungeMember
from app.models.features import ArtistEvent
from app.schemas.community import (
    ArtistCreate,
    ArtistPage,
    ArtistResponse,
    CommentCreate,
    CommentPage,
    CommentResponse,
    PostCreate,
    PostPage,
    PostResponse,
    PostUpdate,
)
from app.services.community import (
    artist_items,
    artist_response,
    get_or_404,
    post_items,
    post_response,
    require_owner,
    save,
)
from app.services.features import attach_images, notify_artist, notify_comment
from app.services.moderation import visible, visible_post
from app.services.throttle import auth_limit

router = APIRouter()
DB = Annotated[AsyncSession, Depends(get_db)]
ID = Annotated[int, Path(gt=0, le=9223372036854775807)]
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0, le=1000000)]


def require_admin(user):
    if user.role != "ADMIN":
        raise HTTPException(403, "관리자 권한이 필요합니다.")


@router.get("/artists", response_model=ArtistPage, tags=["Artists"])
async def list_artists(
    db: DB,
    limit: Limit = 20,
    offset: Offset = 0,
    search: Annotated[Optional[str], Query(max_length=100)] = None,
):
    query = select(Artist)
    if search:
        query = query.where(Artist.name.icontains(search, autoescape=True))
    total = await db.scalar(select(func.count()).select_from(query.subquery()))
    items = await artist_items(
        db, query.order_by(Artist.id.desc()).limit(limit).offset(offset)
    )
    return ArtistPage(items=items, total=total, limit=limit, offset=offset)


@router.post(
    "/artists", response_model=ArtistResponse, status_code=201, tags=["Artists"]
)
async def create_artist(data: ArtistCreate, user: CurrentUser, db: DB):
    require_admin(user)
    values = data.model_dump()
    values["image_url"] = str(data.image_url) if data.image_url else None
    return await artist_response(db, await save(db, Artist(**values)))


@router.get("/artists/{artist_id}", response_model=ArtistResponse, tags=["Artists"])
async def read_artist(artist_id: ID, db: DB):
    return await artist_response(db, await get_or_404(db, Artist, artist_id))


@router.put("/artists/{artist_id}", response_model=ArtistResponse, tags=["Artists"])
async def update_artist(artist_id: ID, data: ArtistCreate, user: CurrentUser, db: DB):
    require_admin(user)
    artist = await get_or_404(db, Artist, artist_id)
    for key, value in data.model_dump().items():
        setattr(artist, key, str(value) if key == "image_url" and value else value)
    return await artist_response(db, await save(db, artist))


@router.delete("/artists/{artist_id}", status_code=204, tags=["Artists"])
async def delete_artist(artist_id: ID, user: CurrentUser, db: DB):
    require_admin(user)
    artist = await get_or_404(db, Artist, artist_id)
    await db.delete(artist)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            409, "게시글이 있는 아티스트는 삭제할 수 없습니다."
        ) from exc
    return Response(status_code=204)


@router.put("/artists/{artist_id}/follow", status_code=204, tags=["Follows"])
async def follow_artist(artist_id: ID, user: CurrentUser, db: DB):
    await get_or_404(db, Artist, artist_id)
    await db.execute(
        insert(ArtistFollow)
        .values(artist_id=artist_id, user_id=user.id)
        .on_conflict_do_nothing()
    )
    await db.commit()
    return Response(status_code=204)


@router.delete("/artists/{artist_id}/follow", status_code=204, tags=["Follows"])
async def unfollow_artist(artist_id: ID, user: CurrentUser, db: DB):
    await get_or_404(db, Artist, artist_id)
    await db.execute(
        delete(ArtistFollow).where(
            ArtistFollow.artist_id == artist_id, ArtistFollow.user_id == user.id
        )
    )
    await db.commit()
    return Response(status_code=204)


@router.get("/users/me/follows", response_model=ArtistPage, tags=["Follows"])
async def my_follows(user: CurrentUser, db: DB, limit: Limit = 20, offset: Offset = 0):
    query = select(Artist).join(ArtistFollow).where(ArtistFollow.user_id == user.id)
    total = await db.scalar(select(func.count()).select_from(query.subquery()))
    return ArtistPage(
        items=await artist_items(
            db, query.order_by(Artist.id.desc()).limit(limit).offset(offset)
        ),
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get("/posts", response_model=PostPage, tags=["Posts"])
async def list_posts(
    db: DB,
    user: OptionalUser,
    limit: Limit = 20,
    offset: Offset = 0,
    artist_id: Annotated[Optional[int], Query(gt=0, le=9223372036854775807)] = None,
    author_id: Annotated[Optional[int], Query(gt=0, le=9223372036854775807)] = None,
    search: Annotated[Optional[str], Query(max_length=200)] = None,
    event_id: Annotated[Optional[int], Query(gt=0, le=9223372036854775807)] = None,
    category: Optional[Literal["free", "review", "fanart", "info"]] = None,
):
    query = visible(select(Post), Post, user)
    if event_id is not None:
        query = query.where(Post.event_id == event_id)
    if category:
        query = query.where(Post.category == category)
    if artist_id is not None:
        query = query.where(Post.artist_id == artist_id)
    if author_id is not None:
        query = query.where(Post.author_id == author_id)
    if search:
        query = query.where(Post.title.icontains(search, autoescape=True))
    total = await db.scalar(select(func.count()).select_from(query.subquery()))
    return PostPage(
        items=await post_items(
            db, query.order_by(Post.id.desc()).limit(limit).offset(offset)
        ),
        total=total,
        limit=limit,
        offset=offset,
    )


@router.post("/posts", response_model=PostResponse, status_code=201, tags=["Posts"])
async def create_post(data: PostCreate, user: CurrentUser, db: DB, request: Request):
    await auth_limit(db, request, f"post:{user.id}", 20, 60)
    if data.event_id is not None:
        event = await get_or_404(db, ArtistEvent, data.event_id)
        if event.kind != "concert":
            raise HTTPException(422, "공연 라운지에만 글을 작성할 수 있습니다.")
        if not await db.get(LoungeMember, (event.id, user.id)):
            raise HTTPException(403, "라운지에 참여한 후 이야기를 작성해주세요.")
        if data.artist_id is not None and data.artist_id != event.artist_id:
            raise HTTPException(422, "공연 아티스트가 일치하지 않습니다.")
        data = data.model_copy(update={"artist_id": event.artist_id})
    if data.artist_id is not None:
        await get_or_404(db, Artist, data.artist_id)
    post = Post(author_id=user.id, **data.model_dump(exclude={"image_ids"}))
    db.add(post)
    await db.flush()
    await attach_images(db, post, data.image_ids, user)
    if post.artist_id:
        artist = await db.get(Artist, post.artist_id)
        await notify_artist(
            db,
            post.artist_id,
            user.id,
            "post",
            f"post:{post.id}",
            f"{artist.name}의 새로운 이야기",
            post.title,
            f"/posts/{post.id}",
            post_id=post.id,
        )
    await save(db, post)
    return await post_response(db, post)


@router.get("/posts/{post_id}", response_model=PostResponse, tags=["Posts"])
async def read_post(post_id: ID, db: DB, user: OptionalUser):
    return await post_response(db, await visible_post(db, post_id, user))


@router.patch("/posts/{post_id}", response_model=PostResponse, tags=["Posts"])
async def update_post(post_id: ID, data: PostUpdate, user: CurrentUser, db: DB):
    post = await get_or_404(db, Post, post_id)
    require_owner(user, post)
    if post.is_hidden:
        raise HTTPException(403, "숨김 처리된 게시글은 수정할 수 없습니다.")
    post.title, post.content = data.title, data.content
    if data.category is not None:
        post.category = data.category
    await attach_images(db, post, data.image_ids, user)
    return await post_response(db, await save(db, post))


@router.delete("/posts/{post_id}", status_code=204, tags=["Posts"])
async def delete_post(post_id: ID, user: CurrentUser, db: DB):
    post = await get_or_404(db, Post, post_id)
    require_owner(user, post)
    await db.delete(post)
    await db.commit()
    return Response(status_code=204)


@router.put("/posts/{post_id}/like", status_code=204, tags=["Likes"])
async def like_post(post_id: ID, user: CurrentUser, db: DB):
    await get_or_404(db, Post, post_id)
    await db.execute(
        insert(PostLike)
        .values(post_id=post_id, user_id=user.id)
        .on_conflict_do_nothing()
    )
    await db.commit()
    return Response(status_code=204)


@router.delete("/posts/{post_id}/like", status_code=204, tags=["Likes"])
async def unlike_post(post_id: ID, user: CurrentUser, db: DB):
    await get_or_404(db, Post, post_id)
    await db.execute(
        delete(PostLike).where(PostLike.post_id == post_id, PostLike.user_id == user.id)
    )
    await db.commit()
    return Response(status_code=204)


@router.get("/posts/{post_id}/comments", response_model=CommentPage, tags=["Comments"])
async def list_comments(
    post_id: ID, db: DB, user: OptionalUser, limit: Limit = 20, offset: Offset = 0
):
    await visible_post(db, post_id, user)
    query = visible(select(Comment), Comment, user).where(Comment.post_id == post_id)
    total = await db.scalar(select(func.count()).select_from(query.subquery()))
    items = (
        await db.scalars(query.order_by(Comment.id).limit(limit).offset(offset))
    ).all()
    return CommentPage(items=items, total=total, limit=limit, offset=offset)


@router.post(
    "/posts/{post_id}/comments",
    response_model=CommentResponse,
    status_code=201,
    tags=["Comments"],
)
async def create_comment(
    post_id: ID, data: CommentCreate, user: CurrentUser, db: DB, request: Request
):
    await auth_limit(db, request, f"comment:{user.id}", 30, 60)
    post = await visible_post(db, post_id, user)
    comment = Comment(post_id=post_id, author_id=user.id, content=data.content)
    db.add(comment)
    await db.flush()
    await notify_comment(db, post, comment, user)
    return await save(db, comment)


@router.patch(
    "/comments/{comment_id}", response_model=CommentResponse, tags=["Comments"]
)
async def update_comment(
    comment_id: ID, data: CommentCreate, user: CurrentUser, db: DB
):
    comment = await get_or_404(db, Comment, comment_id)
    require_owner(user, comment)
    if comment.is_hidden:
        raise HTTPException(403, "숨김 처리된 댓글은 수정할 수 없습니다.")
    comment.content = data.content
    return await save(db, comment)


@router.delete("/comments/{comment_id}", status_code=204, tags=["Comments"])
async def delete_comment(comment_id: ID, user: CurrentUser, db: DB):
    comment = await get_or_404(db, Comment, comment_id)
    require_owner(user, comment)
    await db.delete(comment)
    await db.commit()
    return Response(status_code=204)


@router.get("/users/me/likes", response_model=PostPage, tags=["Likes"])
async def my_likes(user: CurrentUser, db: DB, limit: Limit = 20, offset: Offset = 0):
    query = (
        visible(select(Post), Post, user)
        .join(PostLike)
        .where(PostLike.user_id == user.id)
    )
    total = await db.scalar(select(func.count()).select_from(query.subquery()))
    return PostPage(
        items=await post_items(
            db, query.order_by(Post.id.desc()).limit(limit).offset(offset)
        ),
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get("/users/me/feed", response_model=PostPage, tags=["Follows"])
async def my_feed(user: CurrentUser, db: DB, limit: Limit = 20, offset: Offset = 0):
    query = (
        visible(select(Post), Post, user)
        .join(ArtistFollow, ArtistFollow.artist_id == Post.artist_id)
        .where(ArtistFollow.user_id == user.id)
    )
    total = await db.scalar(select(func.count()).select_from(query.subquery()))
    return PostPage(
        items=await post_items(
            db, query.order_by(Post.id.desc()).limit(limit).offset(offset)
        ),
        total=total,
        limit=limit,
        offset=offset,
    )
