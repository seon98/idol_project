from datetime import datetime
from typing import Literal, Optional

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    HttpUrl,
    model_validator,
)

from app.schemas.community import Input, Title

Category = Literal["free", "review", "fanart", "info"]
EventKind = Literal["comeback", "concert", "broadcast", "birthday", "other"]


class MediaResponse(BaseModel):
    visibility: str = "public"
    model_config = ConfigDict(from_attributes=True)
    id: str
    width: int
    height: int
    url: str


class NotificationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    kind: str
    title: str
    message: str
    href: str
    read_at: Optional[datetime]
    created_at: datetime


class NotificationPage(BaseModel):
    items: list[NotificationResponse]
    total: int
    unread_count: int
    limit: int
    offset: int


class EventCreate(Input):
    artist_id: int = Field(gt=0, le=9223372036854775807)
    title: Title
    kind: EventKind = "other"
    description: str = Field(default="", max_length=10000)
    location: str = Field(default="", max_length=300)
    link_url: Optional[HttpUrl] = Field(default=None, max_length=2048)
    starts_at: AwareDatetime
    ends_at: Optional[AwareDatetime] = None

    @model_validator(mode="after")
    def check_times(self):
        if self.ends_at is not None and self.ends_at < self.starts_at:
            raise ValueError("종료 시각은 시작 시각보다 빠를 수 없습니다.")
        return self


class EventResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    artist_id: int
    title: str
    kind: str
    description: str
    location: str
    link_url: str
    starts_at: datetime
    ends_at: Optional[datetime]
    created_at: datetime
    updated_at: datetime
    artist_name: str = ""
    is_saved: bool = False


class EventPage(BaseModel):
    items: list[EventResponse]
    total: int
    limit: int
    offset: int
