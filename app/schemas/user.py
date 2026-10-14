from datetime import datetime
from typing import Optional

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    HttpUrl,
    field_validator,
    model_validator,
)


class UserCreate(BaseModel):
    """
    회원가입 요청 데이터.
    """

    model_config = ConfigDict(extra="forbid")

    email: EmailStr

    password: str = Field(
        min_length=8,
        max_length=128,
    )

    nickname: str = Field(
        min_length=2,
        max_length=50,
    )

    @field_validator("nickname", mode="before")
    @classmethod
    def validate_nickname(cls, value: str) -> str:
        """
        닉네임 앞뒤 공백을 제거하고
        공백만 입력하는 것을 방지한다.
        """
        if not isinstance(value, str):
            return value
        value = value.strip()

        if not value:
            raise ValueError("닉네임을 입력해주세요.")

        return value


class UserResponse(BaseModel):
    """
    사용자 API 응답 데이터.

    password_hash는 절대 클라이언트에 반환하지 않는다.
    """

    model_config = ConfigDict(
        from_attributes=True,
    )

    id: int
    email: EmailStr
    nickname: str
    role: str
    is_active: bool
    created_at: datetime


class UserLogin(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int


class UserProfile(UserResponse):
    email_verified: bool = False
    bio: str
    avatar_url: str


class PublicProfile(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nickname: str
    bio: str
    avatar_url: str
    created_at: datetime


class UserUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    nickname: Optional[str] = Field(default=None, min_length=2, max_length=50)
    bio: Optional[str] = Field(default=None, max_length=1000)
    avatar_url: Optional[HttpUrl] = Field(default=None, max_length=2048)

    @field_validator("nickname", mode="before")
    @classmethod
    def trim_nickname(cls, value):
        return value.strip() if isinstance(value, str) else value

    @model_validator(mode="after")
    def valid_update(self):
        if not self.model_fields_set:
            raise ValueError("수정할 정보를 입력해주세요.")
        if any(
            getattr(self, field) is None
            for field in self.model_fields_set
            if field != "avatar_url"
        ):
            raise ValueError("닉네임과 소개에는 null을 사용할 수 없습니다.")
        return self


class RefreshRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    refresh_token: str = Field(min_length=32, max_length=200)


class PasswordChange(BaseModel):
    model_config = ConfigDict(extra="forbid")
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class AccountDeactivate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    current_password: str = Field(min_length=1, max_length=128)
