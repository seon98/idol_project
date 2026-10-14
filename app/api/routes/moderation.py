from typing import Literal, Optional

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert

from app.api.dependencies import CurrentUser
from app.api.routes.community import DB, ID, Limit, Offset, require_admin
from app.models.auth_session import AuthSession
from app.models.community import Comment, Post
from app.models.features import Media, PostImage
from app.models.operations import ModerationAudit, Report, UserBlock
from app.models.user import User
from app.schemas.community import Input
from app.schemas.user import PublicProfile
from app.services.community import get_or_404, save
from app.services.throttle import auth_limit

router = APIRouter(tags=["Safety and moderation"])


class ReportCreate(Input):
    target_type: Literal["post", "comment"]
    target_id: int = Field(gt=0, le=9223372036854775807)
    reason: Literal["spam", "abuse", "privacy", "copyright", "other"]
    detail: str = Field(default="", max_length=2000)


class ReportResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    target_type: str
    target_id: int
    reason: str
    detail: str
    status: str
    preview: str = ""


class ReportPage(BaseModel):
    items: list[ReportResponse]
    total: int
    limit: int
    offset: int


class Review(Input):
    action: Literal["dismiss", "hide", "restore", "delete", "suspend", "unsuspend"]
    note: str = Field(min_length=1, max_length=1000)


@router.post("/reports", response_model=ReportResponse, status_code=201)
async def report(data: ReportCreate, user: CurrentUser, db: DB, request: Request):
    await auth_limit(db, request, f"report:{user.id}", 20, 3600)
    target = await get_or_404(
        db, Post if data.target_type == "post" else Comment, data.target_id
    )
    if target.author_id == user.id:
        raise HTTPException(422, "본인의 콘텐츠는 신고할 수 없습니다.")
    return await save(db, Report(reporter_id=user.id, **data.model_dump()))


@router.get("/admin/reports", response_model=ReportPage)
async def reports(
    user: CurrentUser,
    db: DB,
    limit: Limit = 20,
    offset: Offset = 0,
    status: Optional[Literal["open", "resolved", "dismissed"]] = None,
):
    require_admin(user)
    query = select(Report)
    if status:
        query = query.where(Report.status == status)
    total = await db.scalar(select(func.count()).select_from(query.subquery()))
    rows = (
        await db.scalars(query.order_by(Report.id.desc()).limit(limit).offset(offset))
    ).all()
    post_ids = [r.target_id for r in rows if r.target_type == "post"]
    comment_ids = [r.target_id for r in rows if r.target_type == "comment"]
    posts = (
        {
            p.id: p
            for p in (await db.scalars(select(Post).where(Post.id.in_(post_ids)))).all()
        }
        if post_ids
        else {}
    )
    comments = (
        {
            c.id: c
            for c in (
                await db.scalars(select(Comment).where(Comment.id.in_(comment_ids)))
            ).all()
        }
        if comment_ids
        else {}
    )
    items = []
    for row in rows:
        target = (posts if row.target_type == "post" else comments).get(row.target_id)
        preview = target.content[:400] if target else "삭제된 콘텐츠"
        items.append(
            ReportResponse.model_validate(row).model_copy(update={"preview": preview})
        )
    return ReportPage(items=items, total=total, limit=limit, offset=offset)


@router.put("/admin/reports/{report_id}", response_model=ReportResponse)
async def review(report_id: ID, data: Review, user: CurrentUser, db: DB):
    require_admin(user)
    item = await db.scalar(
        select(Report).where(Report.id == report_id).with_for_update()
    )
    if item is None:
        raise HTTPException(404, "신고를 찾을 수 없습니다.")
    target = await db.get(
        Post if item.target_type == "post" else Comment, item.target_id
    )
    if data.action != "dismiss" and target is None:
        raise HTTPException(409, "대상이 삭제되어 신고를 종결하는 것만 가능합니다.")
    if data.action in {"hide", "restore"}:
        target.is_hidden = data.action == "hide"
    elif data.action == "delete":
        if item.target_type == "post":
            image_ids = (
                await db.scalars(
                    select(PostImage.media_id).where(PostImage.post_id == target.id)
                )
            ).all()
            for image_id in image_ids:
                media = await db.get(Media, image_id, with_for_update=True)
                other = await db.scalar(
                    select(PostImage.post_id)
                    .where(
                        PostImage.media_id == image_id, PostImage.post_id != target.id
                    )
                    .limit(1)
                )
                if other is None:
                    media.visibility = "private"
        await db.delete(target)
    elif data.action in {"suspend", "unsuspend"}:
        author = await get_or_404(db, User, target.author_id)
        if author.role == "ADMIN":
            raise HTTPException(403, "관리자 계정은 이 화면에서 제재할 수 없습니다.")
        author.is_suspended = data.action == "suspend"
        if author.is_suspended:
            await db.execute(
                delete(AuthSession).where(AuthSession.user_id == author.id)
            )
    item.status = "dismissed" if data.action == "dismiss" else "resolved"
    db.add(
        ModerationAudit(
            admin_id=user.id,
            report_id=item.id,
            action=data.action,
            target_type=item.target_type,
            target_id=item.target_id,
            note=data.note,
        )
    )
    await save(db, item)
    return item


@router.get("/admin/moderation-audit")
async def audit(user: CurrentUser, db: DB, limit: Limit = 20, offset: Offset = 0):
    require_admin(user)
    total = await db.scalar(select(func.count()).select_from(ModerationAudit))
    rows = (
        await db.scalars(
            select(ModerationAudit)
            .order_by(ModerationAudit.id.desc())
            .limit(limit)
            .offset(offset)
        )
    ).all()
    return {
        "items": [
            {
                "id": r.id,
                "admin_id": r.admin_id,
                "report_id": r.report_id,
                "action": r.action,
                "target_type": r.target_type,
                "target_id": r.target_id,
                "note": r.note,
                "created_at": r.created_at,
            }
            for r in rows
        ],
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@router.put("/users/{user_id}/block", status_code=204)
async def block(user_id: ID, user: CurrentUser, db: DB):
    await get_or_404(db, User, user_id)
    if user_id == user.id:
        raise HTTPException(422, "본인은 차단할 수 없습니다.")
    await db.execute(
        insert(UserBlock)
        .values(blocker_id=user.id, blocked_id=user_id)
        .on_conflict_do_nothing()
    )
    await db.commit()
    return Response(status_code=204)


@router.delete("/users/{user_id}/block", status_code=204)
async def unblock(user_id: ID, user: CurrentUser, db: DB):
    await db.execute(
        delete(UserBlock).where(
            UserBlock.blocker_id == user.id, UserBlock.blocked_id == user_id
        )
    )
    await db.commit()
    return Response(status_code=204)


@router.get("/users/me/blocks")
async def blocks(user: CurrentUser, db: DB, limit: Limit = 20, offset: Offset = 0):
    query = (
        select(User)
        .join(UserBlock, UserBlock.blocked_id == User.id)
        .where(UserBlock.blocker_id == user.id)
    )
    total = await db.scalar(select(func.count()).select_from(query.subquery()))
    rows = (await db.scalars(query.order_by(User.id).limit(limit).offset(offset))).all()
    return {
        "items": [PublicProfile.model_validate(r) for r in rows],
        "total": total,
        "limit": limit,
        "offset": offset,
    }
