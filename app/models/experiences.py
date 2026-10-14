from datetime import datetime
from typing import Optional

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.community import TimestampMixin


class LoungeMember(Base):
    __tablename__ = "lounge_members"
    event_id: Mapped[int] = mapped_column(
        ForeignKey("artist_events.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class PassportEntry(TimestampMixin, Base):
    __tablename__ = "passport_entries"
    __table_args__ = (
        UniqueConstraint("user_id", "event_id", name="uq_passport_user_event"),
        CheckConstraint("rating BETWEEN 1 AND 5", name="ck_passport_rating"),
    )
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    event_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("artist_events.id", ondelete="SET NULL")
    )
    title: Mapped[str] = mapped_column(String(200))
    artist_name: Mapped[str] = mapped_column(String(100))
    location: Mapped[str] = mapped_column(String(300))
    performed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    rating: Mapped[int]
    note: Mapped[str] = mapped_column(Text)
    favorite_song: Mapped[str] = mapped_column(String(200))
    cover_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("media.id", ondelete="RESTRICT")
    )
