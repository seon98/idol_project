"""Explicit local administration: uv run python -m app.cli --help."""

import argparse
import asyncio
from datetime import datetime, timezone

from sqlalchemy import delete, select

from app.db.session import AsyncSessionLocal, engine
from app.models.auth_session import AuthSession
from app.models.auth_throttle import AuthThrottle
from app.models.user import User
from app.services.maintenance import cleanup_media, cleanup_tokens, reminders


async def run(args):
    try:
        async with AsyncSessionLocal() as db:
            if args.command == "promote-admin":
                user = await db.scalar(select(User).where(User.email == args.email))
                if user is None or not user.is_active:
                    raise SystemExit(
                        "활성 사용자 계정을 찾을 수 없습니다. 먼저 회원가입하세요."
                    )
                user.role = "ADMIN"
                await db.commit()
                print("관리자 권한을 부여했습니다.")
            elif args.command == "cleanup-media":
                count = await cleanup_media(db, args.apply)
                print(
                    f"정리 대상 사진 {count}장. {'삭제 완료' if args.apply else '미리보기만 수행'}"
                )
            elif args.command == "remind-events":
                print(f"새 일정 알림 {await reminders(db)}개를 생성했습니다.")
            else:
                await cleanup_tokens(db)
                result = await db.execute(
                    delete(AuthSession).where(
                        AuthSession.expires_at <= datetime.now(timezone.utc)
                    )
                )
                await db.commit()
                await db.execute(
                    delete(AuthThrottle).where(
                        AuthThrottle.expires_at <= datetime.now(timezone.utc)
                    )
                )
                await db.commit()
                print(f"만료된 세션 {result.rowcount}개를 삭제했습니다.")
    finally:
        await engine.dispose()


def main():
    parser = argparse.ArgumentParser(description="STAGE local administration")
    commands = parser.add_subparsers(dest="command", required=True)
    promote = commands.add_parser(
        "promote-admin", help="Promote an existing active user"
    )
    promote.add_argument("email")
    commands.add_parser(
        "cleanup-sessions", help="Remove expired sessions and account tokens"
    )
    media = commands.add_parser(
        "cleanup-media", help="Preview unattached photos older than 24 hours"
    )
    media.add_argument("--apply", action="store_true")
    commands.add_parser(
        "remind-events", help="Generate deduplicated 24-hour in-app event reminders"
    )
    asyncio.run(run(parser.parse_args()))


if __name__ == "__main__":
    main()
