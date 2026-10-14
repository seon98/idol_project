"""Browser-test server with an owned disposable PostgreSQL database registry."""
import asyncio
import json
import os
from pathlib import Path
import re
import signal
import shutil
import subprocess
import sys
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import create_async_engine
from app.core.config import settings

REGISTRY = ROOT / 'frontend' / '.e2e-databases.json'
ADMIN_URL = make_url(settings.DATABASE_URL).set(database='postgres')


def owned_names():
    return json.loads(REGISTRY.read_text()) if REGISTRY.exists() else []


def register(name):
    REGISTRY.write_text(json.dumps(list(dict.fromkeys(owned_names() + [name]))))


def forget(name):
    REGISTRY.write_text(json.dumps([item for item in owned_names() if item != name]))


async def database(name, create):
    if not re.fullmatch(r'stage_e2e_[0-9a-f]{32}', name):
        raise ValueError('Invalid owned test database name')
    engine = create_async_engine(ADMIN_URL, isolation_level='AUTOCOMMIT')
    try:
        async with engine.connect() as conn:
            if create:
                await conn.execute(text(f'CREATE DATABASE {name}'))
                register(name)
            else:
                await conn.execute(text('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = :name AND pid <> pg_backend_pid()'), {'name': name})
                await conn.execute(text(f'DROP DATABASE IF EXISTS {name}'))
                forget(name)
                shutil.rmtree(ROOT / "frontend" / ".e2e-uploads" / name, ignore_errors=True)
                shutil.rmtree(ROOT / "frontend" / ".e2e-mail" / name, ignore_errors=True)
    finally:
        await engine.dispose()


async def cleanup():
    for name in owned_names():
        await database(name, False)


async def seed(url):
    from sqlalchemy.ext.asyncio import async_sessionmaker
    from app.core.security import hash_password
    from app.models.user import User
    engine = create_async_engine(url)
    try:
        async with async_sessionmaker(engine)() as session:
            session.add(User(email='admin@example.com', nickname='STAGE 관리자', password_hash=hash_password('Stage-test-123!'), role='ADMIN'))
            await session.commit()
    finally:
        await engine.dispose()


def serve():
    asyncio.run(cleanup())
    name = 'stage_e2e_' + uuid4().hex
    url = ADMIN_URL.set(database=name)
    child = None

    def stop(signum, frame):
        if child is not None:
            child.terminate()

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    try:
        asyncio.run(database(name, True))
        env = dict(os.environ, DATABASE_URL=url.render_as_string(hide_password=False), DEBUG='false', EMAIL_BACKEND='local', LOCAL_MAIL_DIR=str(ROOT / 'frontend' / '.e2e-mail' / name), MEDIA_ROOT=str(ROOT / 'frontend' / '.e2e-uploads' / name))
        subprocess.run([sys.executable, '-m', 'alembic', 'upgrade', 'head'], cwd=ROOT, env=env, check=True)
        asyncio.run(seed(url))
        child = subprocess.Popen([sys.executable, '-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '8012'], cwd=ROOT, env=env)
        child.wait()
    finally:
        if child is not None and child.poll() is None:
            child.terminate()
            child.wait(timeout=10)
        asyncio.run(database(name, False))


if __name__ == '__main__':
    if '--cleanup' in sys.argv:
        asyncio.run(cleanup())
    else:
        serve()
