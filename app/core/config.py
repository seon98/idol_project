from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """
    STAGE 애플리케이션 환경설정.
    """

    APP_NAME: str = "STAGE API"
    APP_VERSION: str = "0.1.0"
    DEBUG: bool = False

    API_V1_PREFIX: str = "/api/v1"

    JWT_SECRET_KEY: SecretStr = Field(min_length=32)
    ACCESS_TOKEN_EXPIRE_MINUTES: int = Field(default=30, ge=1, le=1440)
    REFRESH_TOKEN_EXPIRE_DAYS: int = Field(default=14, ge=1, le=90)
    CORS_ORIGINS: list[str] = []

    AUTH_LOGIN_LIMIT: int = Field(default=60, ge=1, le=10000)
    AUTH_SIGNUP_LIMIT: int = Field(default=30, ge=1, le=10000)
    AUTH_REFRESH_LIMIT: int = Field(default=120, ge=1, le=10000)
    AUTH_WINDOW_SECONDS: int = Field(default=300, ge=1, le=86400)

    EMAIL_BACKEND: Literal["disabled", "local", "smtp"] = "disabled"
    LOCAL_MAIL_DIR: str = ".local-mail"
    FRONTEND_URL: str = "http://127.0.0.1:5173"
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: SecretStr = SecretStr("")
    SMTP_FROM: str = "noreply@stage.example"

    MEDIA_ROOT: str = "uploads"

    # PostgreSQL 연결 주소
    DATABASE_URL: str

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    """
    Settings 객체를 한 번 생성한 뒤 재사용한다.
    """
    return Settings()


settings = get_settings()
