import logging
import os
import sys
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

# When main.py is run directly, Python puts backend/app on sys.path.
# Add backend itself so the app.* package imports resolve correctly.
_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))
if __name__ == "__main__":
    os.chdir(_BACKEND_DIR)

from app.config import settings
from app.database import engine
from app.models import Base
from app.routers import air, board, lookups, sea, users
from sqlalchemy import text
from app.scheduler import build_scheduler

logging.basicConfig(level=logging.INFO)


@asynccontextmanager
async def lifespan(app: FastAPI):
    if settings.auto_create_tables:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
            if engine.dialect.name == "sqlite":
                tables = (await conn.execute(text("PRAGMA table_info(app_users)"))).all()
                columns = {row[1] for row in tables}
                if "username" not in columns:
                    await conn.execute(text("ALTER TABLE app_users ADD COLUMN username VARCHAR(64)"))
                    await conn.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_app_users_username ON app_users(username)"))
                if "password_hash" not in columns:
                    await conn.execute(text("ALTER TABLE app_users ADD COLUMN password_hash TEXT"))
    sched = build_scheduler() if settings.scheduler_enabled else None
    if sched:
        sched.start()
    yield
    if sched:
        sched.shutdown(wait=False)


app = FastAPI(title="Import Clearance Tracker", version="1.0.0", lifespan=lifespan,
              description="Sea & Air import clearance tracker - statuses, alerts and the Action Board are computed server-side.")
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins, allow_methods=["*"], allow_headers=["*"])
for r in (lookups.router, sea.router, air.router, board.router, users.router):
    app.include_router(r)


@app.get("/api/health", tags=["meta"])
async def health():
    return {"ok": True}


# Serve the built React app (frontend/dist) with SPA fallback - /sea /air /action-board /dashboard
_dist = Path(settings.frontend_dist)
if _dist.is_dir():
    app.mount("/assets", StaticFiles(directory=_dist / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    async def spa(path: str):
        f = _dist / path
        return FileResponse(f if path and f.is_file() else _dist / "index.html")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8000)
