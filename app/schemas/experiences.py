from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.community import Input, PostImageResponse
from app.schemas.features import EventResponse


class LoungeResponse(EventResponse):
    member_count: int = 0
    post_count: int = 0


class LoungePage(BaseModel):
    items: list[LoungeResponse]
    total: int
    limit: int
    offset: int


class PassportUpdate(Input):
    rating: int = Field(default=5, ge=1, le=5)
    note: str = Field(default="", max_length=10000)
    favorite_song: str = Field(default="", max_length=200)
    cover_id: Optional[str] = Field(default=None, pattern=r"^[0-9a-f]{32}$")


class PassportCreate(PassportUpdate):
    event_id: int = Field(gt=0, le=9223372036854775807)


class PassportResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    event_id: Optional[int]
    title: str
    artist_name: str
    location: str
    performed_at: datetime
    rating: int
    note: str
    favorite_song: str
    cover_id: Optional[str]
    cover: Optional[PostImageResponse] = None
    created_at: datetime
    updated_at: datetime


class PassportPage(BaseModel):
    items: list[PassportResponse]
    total: int
    limit: int
    offset: int
