"""Local backup + safe restore drill. Requires the development postgres container."""

import argparse
import asyncio
import hashlib
import json
import os
import shutil
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import settings


def docker(command, **kwargs):
    return subprocess.run(
        ["docker", "exec", "-i", "stage-postgres", *command], check=True, **kwargs
    )


def checksum(path):
    with path.open("rb") as source:
        digest = hashlib.sha256()
        for block in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(block)
        return digest.hexdigest()


def backup(output):
    os.umask(0o077)
    folder = Path(output) / (
        "stage-"
        + datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        + "-"
        + uuid4().hex[:8]
    )
    folder.mkdir(parents=True, exist_ok=False)
    url = make_url(settings.DATABASE_URL)
    try:
        with (folder / "database.dump").open("wb") as destination:
            docker(
                ["pg_dump", "-U", url.username, "-d", url.database, "-Fc"],
                stdout=destination,
            )
        media = folder / "media"
        media.mkdir()
        root = Path(settings.MEDIA_ROOT)
        if root.exists():
            for file in root.glob("*.webp"):
                if file.is_symlink():
                    raise RuntimeError("Symlink media is not supported")
                shutil.copy2(file, media / file.name)
        paths = [folder / "database.dump", *media.glob("*.webp")]
        manifest = {
            "format": 1,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "files": {str(p.relative_to(folder)): checksum(p) for p in paths},
        }
        (folder / "manifest.json").write_text(json.dumps(manifest, indent=2))
    except Exception:
        shutil.rmtree(folder)
        raise
    print(str(folder.resolve()))
    return folder


def verify(folder):
    folder = Path(folder).resolve()
    manifest = json.loads((folder / "manifest.json").read_text())
    if manifest.get("format") != 1 or "database.dump" not in manifest["files"]:
        raise ValueError("Unsupported backup manifest")
    for name, expected in manifest["files"].items():
        file = (folder / name).resolve()
        if (
            folder not in file.parents
            or file.is_symlink()
            or checksum(file) != expected
        ):
            raise ValueError("Backup integrity check failed")
    return folder


async def drill(folder):
    folder = verify(folder)
    name = "stage_restore_" + uuid4().hex
    url = make_url(settings.DATABASE_URL)
    admin = create_async_engine(
        url.set(database="postgres"), isolation_level="AUTOCOMMIT"
    )
    created = False
    restored = None
    try:
        async with admin.connect() as conn:
            await conn.execute(text(f"CREATE DATABASE {name}"))
            created = True
        with (folder / "database.dump").open("rb") as source:
            docker(
                [
                    "pg_restore",
                    "--exit-on-error",
                    "--no-owner",
                    "--no-privileges",
                    "-U",
                    url.username,
                    "-d",
                    name,
                ],
                stdin=source,
            )
        restored = create_async_engine(url.set(database=name))
        async with restored.connect() as conn:
            revision = await conn.scalar(
                text("SELECT version_num FROM alembic_version")
            )
            media_ids = (
                (await conn.execute(text("SELECT id FROM media"))).scalars().all()
            )
            missing = [
                id
                for id in media_ids
                if not (folder / "media" / f"{id}.webp").is_file()
            ]
            if missing:
                raise RuntimeError(
                    f"Backup has {len(missing)} missing referenced photos"
                )
            counts = {
                table: await conn.scalar(text(f"SELECT count(*) FROM {table}"))
                for table in ["users", "posts", "comments", "passport_entries", "media"]
            }
        print(
            json.dumps(
                {
                    "restore": "ok",
                    "revision": revision,
                    "counts": counts,
                    "photos_verified": len(media_ids),
                }
            )
        )
    finally:
        if restored:
            await restored.dispose()
        if created:
            async with admin.connect() as conn:
                await conn.execute(
                    text(
                        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=:name AND pid<>pg_backend_pid()"
                    ),
                    {"name": name},
                )
                await conn.execute(text(f"DROP DATABASE {name}"))
        await admin.dispose()


def main():
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest="command", required=True)
    create = commands.add_parser("create")
    create.add_argument("--output", default="backups")
    create.add_argument(
        "--maintenance-confirmed",
        action="store_true",
        required=True,
        help="Stop writers before taking DB and file snapshot",
    )
    check = commands.add_parser("verify")
    check.add_argument("folder")
    restore = commands.add_parser("drill")
    restore.add_argument("folder")
    args = parser.parse_args()
    if args.command == "create":
        backup(args.output)
    elif args.command == "verify":
        verify(args.folder)
        print("Backup integrity: ok")
    else:
        asyncio.run(drill(args.folder))


if __name__ == "__main__":
    main()
