from datetime import datetime, timedelta, timezone
from uuid import uuid4

import jwt
from pwdlib import PasswordHash

from app.core.config import settings

# pwdlib에서 권장하는 안전한 비밀번호 해싱 설정을 사용한다.
# 현재 권장 알고리즘은 Argon2이다.
password_hash = PasswordHash.recommended()


def hash_password(password: str) -> str:
    """
    평문 비밀번호를 안전한 Hash 값으로 변환한다.

    평문 비밀번호는 데이터베이스에 저장하지 않는다.
    """
    return password_hash.hash(password)


def verify_password(
    plain_password: str,
    hashed_password: str,
) -> bool:
    """
    로그인 시 입력된 비밀번호와 저장된 Hash를 비교한다.
    """
    return password_hash.verify(
        plain_password,
        hashed_password,
    )


def create_access_token(user_id: int, session_id: str) -> str:
    now = datetime.now(timezone.utc)
    return jwt.encode(
        {
            "sub": str(user_id),
            "sid": session_id,
            "iat": now,
            "exp": now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
            "iss": settings.APP_NAME,
            "aud": "stage-api",
            "type": "access",
            "jti": uuid4().hex,
        },
        settings.JWT_SECRET_KEY.get_secret_value(),
        algorithm="HS256",
    )


def decode_access_token(token: str) -> dict:
    claims = jwt.decode(
        token,
        settings.JWT_SECRET_KEY.get_secret_value(),
        algorithms=["HS256"],
        issuer=settings.APP_NAME,
        audience="stage-api",
        options={"require": ["sub", "sid", "iat", "exp", "iss", "aud", "type", "jti"]},
    )
    if claims["type"] != "access":
        raise jwt.InvalidTokenError("Invalid token type")
    return claims
