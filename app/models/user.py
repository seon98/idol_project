from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    String,
    func,
    true,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class User(Base):
    """
    STAGE 서비스 사용자 모델.

    회원 인증 및 프로필의 기본 정보를 저장한다.
    """

    __tablename__ = "users"

    # 사용자 고유 ID
    id: Mapped[int] = mapped_column(
        BigInteger,
        primary_key=True,
        autoincrement=True,
    )

    # 로그인에 사용할 이메일
    email: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
        unique=True,
        index=True,
    )

    # 실제 비밀번호는 절대 저장하지 않고 Hash 값만 저장한다.
    password_hash: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )

    # 서비스에서 사용할 닉네임
    nickname: Mapped[str] = mapped_column(
        String(50),
        nullable=False,
        unique=True,
        index=True,
    )

    bio: Mapped[str] = mapped_column(String(1000), default="", server_default="")
    avatar_url: Mapped[str] = mapped_column(String(2048), default="", server_default="")

    # 사용자 권한
    role: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="USER",
        server_default="USER",
    )

    email_verified: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false"
    )
    is_suspended: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false"
    )

    # 계정 활성화 상태
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=true(),
    )

    # 계정 생성 시간
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    # 계정 수정 시간
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )
