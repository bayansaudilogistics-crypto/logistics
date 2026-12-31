import os
import tempfile

_tmp = tempfile.mkdtemp()
os.environ.update(DATABASE_URL=f"sqlite+aiosqlite:///{_tmp}/test.db", FROZEN_TODAY="2026-12-21", SCHEDULER_ENABLED="false",
                  POD_DIR=f"{_tmp}/pods", FRONTEND_DIST="/nonexistent", AUTO_CREATE_TABLES="false")

import httpx          # noqa: E402
import pytest_asyncio  # noqa: E402

from app.database import SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Base  # noqa: E402
from app.seed import seed_master, seed_samples  # noqa: E402


@pytest_asyncio.fixture
async def client():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    async with SessionLocal() as s:
        await seed_samples(s, await seed_master(s))
        await s.commit()
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as c:
        login = await c.post("/api/auth/login", json={"username": "developer", "password": "dev@123"})
        assert login.status_code == 200
        yield c
