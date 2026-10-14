from datetime import datetime
from typing import Optional

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class Artist(TimestampMixin, Base):
    __tablename__ = "artists"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    slug: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    description: Mapped[str] = mapped_column(Text, default="", server_default="")
    image_url: Mapped[Optional[str]] = mapped_column(String(2048))


class Post(TimestampMixin, Base):
    is_hidden: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false"
    )
    __tablename__ = "posts"
    __table_args__ = (
        Index("ix_posts_artist_id_id", "artist_id", "id"),
        Index("ix_posts_author_id", "author_id"),
        Index("ix_posts_category_id", "category", "id"),
        CheckConstraint(
            "category IN ('free', 'review', 'fanart', 'info')", name="ck_post_category"
        ),
    )
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    author_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    artist_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("artists.id", ondelete="RESTRICT")
    )
    event_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("artist_events.id", ondelete="SET NULL"), index=True
    )
    category: Mapped[str] = mapped_column(
        String(20), default="free", server_default="free"
    )
    title: Mapped[str] = mapped_column(String(200))
    content: Mapped[str] = mapped_column(Text)


class Comment(TimestampMixin, Base):
    is_hidden: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false"
    )
    __tablename__ = "comments"
    __table_args__ = (
        Index("ix_comments_post_id_id", "post_id", "id"),
        Index("ix_comments_author_id", "author_id"),
    )
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    post_id: Mapped[int] = mapped_column(ForeignKey("posts.id", ondelete="CASCADE"))
    author_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    content: Mapped[str] = mapped_column(Text)


class PostLike(Base):
    __tablename__ = "post_likes"
    post_id: Mapped[int] = mapped_column(
        ForeignKey("posts.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class ArtistFollow(Base):
    __tablename__ = "artist_follows"
    artist_id: Mapped[int] = mapped_column(
        ForeignKey("artists.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
