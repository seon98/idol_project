from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import func, select

from app.api.dependencies import CurrentUser
from app.api.routes.community import DB, require_admin
from app.models.community import Artist, Comment, Post
from app.models.experiences import LoungeMember
from app.models.features import ArtistEvent
from app.models.user import User

router = APIRouter(tags=["Administration"])


class Overview(BaseModel):
    active_users: int
    artists: int
    posts: int
    comments: int
    events: int
    concerts: int
    lounge_memberships: int


@router.get("/admin/overview", response_model=Overview)
async def overview(user: CurrentUser, db: DB):
    require_admin(user)
    # One SQL statement; counts only, with no private passport content or user details.
    counts = [
        select(func.count()).select_from(User).where(User.is_active.is_(True)),
        select(func.count()).select_from(Artist),
        select(func.count()).select_from(Post),
        select(func.count()).select_from(Comment),
        select(func.count()).select_from(ArtistEvent),
        select(func.count())
        .select_from(ArtistEvent)
        .where(ArtistEvent.kind == "concert"),
        select(func.count()).select_from(LoungeMember),
    ]
    row = (await db.execute(select(*(q.scalar_subquery() for q in counts)))).one()
    return Overview(**dict(zip(Overview.model_fields, row)))
