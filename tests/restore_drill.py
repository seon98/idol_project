"""Disposable restore verification with posts, comments and public/private photo fixtures."""

import asyncio
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4

from PIL import Image
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.backup import backup, drill
from app.core.config import settings
from app.core.security import hash_password
from app.models.community import Artist, Comment, Post
from app.models.experiences import PassportEntry
from app.models.features import ArtistEvent, Media, PostImage
from app.models.user import User


async def main():
    original_url = settings.DATABASE_URL
    original_media = settings.MEDIA_ROOT
    url = make_url(original_url)
    name = "stage_backup_fixture_" + uuid4().hex
    admin = create_async_engine(
        url.set(database="postgres"), isolation_level="AUTOCOMMIT"
    )
    engine = None
    created = False
    try:
        async with admin.connect() as connection:
            await connection.execute(text(f"CREATE DATABASE {name}"))
            created = True
        fixture_url = url.set(database=name).render_as_string(hide_password=False)
        subprocess.run(
            [sys.executable, "-m", "alembic", "upgrade", "head"],
            env=dict(os.environ, DATABASE_URL=fixture_url),
            stdout=subprocess.DEVNULL,
            check=True,
        )
        engine = create_async_engine(fixture_url)
        with TemporaryDirectory() as folder:
            settings.DATABASE_URL = fixture_url
            settings.MEDIA_ROOT = folder
            async with async_sessionmaker(engine, expire_on_commit=False)() as db:
                user = User(
                    email="restore-test@example.com",
                    nickname="Restore fixture",
                    password_hash=hash_password("Fixture-only-password"),
                )
                artist = Artist(name="Restore artist", slug="restore-fixture")
                db.add_all([user, artist])
                await db.flush()
                event = ArtistEvent(
                    artist_id=artist.id,
                    title="Fixture concert",
                    kind="concert",
                    starts_at=datetime.now(timezone.utc),
                )
                post = Post(
                    author_id=user.id,
                    artist_id=artist.id,
                    title="Fixture story",
                    content="Recovered content",
                )
                db.add_all([event, post])
                await db.flush()
                public = Media(
                    id=uuid4().hex,
                    owner_id=user.id,
                    width=20,
                    height=20,
                    visibility="public",
                )
                private = Media(
                    id=uuid4().hex,
                    owner_id=user.id,
                    width=20,
                    height=20,
                    visibility="private",
                )
                db.add_all([public, private])
                await db.flush()
                db.add_all(
                    [
                        Comment(
                            post_id=post.id,
                            author_id=user.id,
                            content="Recovered comment",
                        ),
                        PostImage(post_id=post.id, media_id=public.id, position=0),
                        PassportEntry(
                            user_id=user.id,
                            event_id=event.id,
                            title=event.title,
                            artist_name=artist.name,
                            location="Fixture hall",
                            performed_at=event.starts_at,
                            rating=5,
                            note="Private memory",
                            favorite_song="Encore",
                            cover_id=private.id,
                        ),
                    ]
                )
                await db.commit()
                for media, color in [(public, "purple"), (private, "pink")]:
                    Image.new("RGB", (20, 20), color).save(
                        Path(folder) / f"{media.id}.webp", format="WEBP"
                    )
            snapshot = backup("backups/restore-fixtures")
            await engine.dispose()
            engine = None
            await drill(snapshot)
    finally:
        settings.DATABASE_URL = original_url
        settings.MEDIA_ROOT = original_media
        if engine:
            await engine.dispose()
        if created:
            async with admin.connect() as connection:
                await connection.execute(text(f"DROP DATABASE {name}"))
        await admin.dispose()


if __name__ == "__main__":
    asyncio.run(main())
