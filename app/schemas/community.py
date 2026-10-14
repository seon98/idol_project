from datetime import datetime
from typing import Annotated, Literal, Optional

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    HttpUrl,
    StringConstraints,
    field_validator,
)

Name = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)
]
Title = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)
]
Content = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=20000)
]
CommentContent = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)
]
Slug = Annotated[
    str,
    StringConstraints(
        min_length=1, max_length=100, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$"
    ),
]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ArtistCreate(Input):
    name: Name
    slug: Slug
    description: str = Field(default="", max_length=10000)
    image_url: Optional[HttpUrl] = Field(default=None, max_length=2048)


class ArtistResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    slug: str
    description: str
    image_url: Optional[str]
    created_at: datetime
    updated_at: datetime
    follower_count: int = 0


class PostImageResponse(BaseModel):
    visibility: str = "public"
    id: str
    url: str
    width: int
    height: int


class PostCreate(Input):
    event_id: Optional[int] = Field(default=None, gt=0, le=9223372036854775807)
    category: Literal["free", "review", "fanart", "info"] = "free"
    image_ids: list[str] = Field(default_factory=list, max_length=6)

    @field_validator("image_ids")
    @classmethod
    def unique_images(cls, value):
        if len(value) != len(set(value)) or any(
            len(v) != 32 or any(c not in "0123456789abcdef" for c in v) for v in value
        ):
            raise ValueError("유효하고 중복되지 않는 사진 ID를 지정해주세요.")
        return value

    artist_id: Optional[int] = Field(default=None, gt=0, le=9223372036854775807)
    title: Title
    content: Content


class PostUpdate(Input):
    category: Optional[Literal["free", "review", "fanart", "info"]] = None
    image_ids: Optional[list[str]] = Field(default=None, max_length=6)

    @field_validator("image_ids")
    @classmethod
    def unique_images(cls, value):
        return None if value is None else PostCreate.unique_images(value)

    title: Title
    content: Content


class PostResponse(BaseModel):
    event_id: Optional[int] = None
    model_config = ConfigDict(from_attributes=True)
    id: int
    author_id: int
    artist_id: Optional[int]
    title: str
    content: str
    created_at: datetime
    updated_at: datetime
    category: str = "free"
    images: list[PostImageResponse] = Field(default_factory=list)
    like_count: int = 0
    comment_count: int = 0


class CommentCreate(Input):
    content: CommentContent


class CommentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    post_id: int
    author_id: int
    content: str
    created_at: datetime
    updated_at: datetime


class ArtistPage(BaseModel):
    items: list[ArtistResponse]
    total: int
    limit: int
    offset: int


class PostPage(BaseModel):
    items: list[PostResponse]
    total: int
    limit: int
    offset: int


class CommentPage(BaseModel):
    items: list[CommentResponse]
    total: int
    limit: int
    offset: int
