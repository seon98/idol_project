import json
import secrets
import smtplib
import ssl
from email.message import EmailMessage
from pathlib import Path

from fastapi import HTTPException

from app.core.config import settings


def deliver(email, kind, token):
    if settings.EMAIL_BACKEND == "disabled":
        raise HTTPException(503, "이메일 발송 환경이 아직 설정되지 않았습니다.")
    path = "/reset-password" if kind == "reset" else "/verify-email"
    link = f"{settings.FRONTEND_URL.rstrip('/')}{path}?token={token}"
    subject = "STAGE 비밀번호 재설정" if kind == "reset" else "STAGE 이메일 인증"
    if settings.EMAIL_BACKEND == "local":
        folder = Path(settings.LOCAL_MAIL_DIR)
        folder.mkdir(mode=0o700, parents=True, exist_ok=True)
        file = folder / f"{secrets.token_hex(12)}.json"
        with file.open("x", encoding="utf-8") as output:
            file.chmod(0o600)
            json.dump(
                {"to": email, "subject": subject, "kind": kind, "link": link},
                output,
                ensure_ascii=False,
            )
        return
    message = EmailMessage()
    message["From"] = settings.SMTP_FROM
    message["To"] = email
    message["Subject"] = subject
    message.set_content(
        f"요청하신 작업을 진행하려면 아래 링크를 열어주세요.\n{link}\n이 링크는 30분 후 만료되고 한 번만 사용할 수 있습니다. 요청하지 않았다면 무시하세요."
    )
    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as connection:
        connection.starttls(context=ssl.create_default_context())
        if settings.SMTP_USER:
            connection.login(
                settings.SMTP_USER, settings.SMTP_PASSWORD.get_secret_value()
            )
        connection.send_message(message)
