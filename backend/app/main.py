import logging
import os
import subprocess
import sys
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select, text

# When main.py is run directly, Python puts backend/app on sys.path.
# Add backend itself so the app.* package imports resolve correctly.
_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))
if __name__ == "__main__":
    os.chdir(_BACKEND_DIR)

from app.config import settings
from app.auth import SESSION_COOKIE_NAME, hash_session_token, utc_now
from app.database import SessionLocal, engine
from app.models import AppUser, Base, UserSession
from app.routers import air, board, lookups, sea, users
from app.services.scheduler import build_scheduler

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
                if "is_developer" not in columns:
                    await conn.execute(text("ALTER TABLE app_users ADD COLUMN is_developer BOOLEAN NOT NULL DEFAULT 0"))
                    await conn.execute(text("UPDATE app_users SET is_developer = 1 WHERE lower(username) = 'developer'"))
    sched = build_scheduler() if settings.scheduler_enabled else None
    if sched:
        sched.start()
    yield
    if sched:
        sched.shutdown(wait=False)


app = FastAPI(title="Import Clearance Tracker", version="1.0.0", lifespan=lifespan,
              description="Sea & Air import clearance tracker - statuses, alerts and the Action Board are computed server-side.")
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins, allow_methods=["*"], allow_headers=["*"], allow_credentials=True)


@app.middleware("http")
async def require_active_session(request: Request, call_next):
    path = request.url.path
    if not path.startswith("/api/") or path in {"/api/auth/login", "/api/auth/logout", "/api/health"}:
        return await call_next(request)

    token = request.cookies.get(SESSION_COOKIE_NAME)
    auth_session = None
    user = None
    if token:
        async with SessionLocal() as session:
            auth_session = (await session.execute(
                select(UserSession).where(UserSession.token_hash == hash_session_token(token))
            )).scalars().first()
            if auth_session:
                if auth_session.expires_at <= utc_now():
                    await session.delete(auth_session)
                    await session.commit()
                    auth_session = None
                else:
                    user = await session.get(AppUser, auth_session.user_id)
                    if user is None or not user.active:
                        await session.delete(auth_session)
                        await session.commit()
                        auth_session = None

    if not auth_session or not user:
        response = JSONResponse(status_code=401, content={"detail": "Session expired or account inactive"})
        response.delete_cookie(SESSION_COOKIE_NAME, path="/", httponly=True, samesite="lax",
                              secure=request.url.scheme == "https")
        return response

    request.state.user_id = user.id
    request.state.session_id = auth_session.id
    return await call_next(request)


for r in (lookups.router, sea.router, air.router, board.router, users.router):
    app.include_router(r)


@app.get("/api/health", tags=["meta"])
async def health():
    return {"ok": True}


# Serve the built React app (frontend/dist) with SPA fallback - /sea /air /action-board /dashboard
_dist = Path(settings.frontend_dist)


@app.get("/", include_in_schema=False)
async def root():
    index = _dist / "index.html"
    if index.is_file():
        return FileResponse(index)
    return {
        "message": "The backend is running, but the frontend has not been built.",
        "frontend_dev_url": "http://localhost:5173",
        "instructions": "Run `npm run dev` from the frontend directory to start the UI.",
        "api_docs": "/docs",
    }


async def spa(path: str):
    file_path = _dist / path
    return FileResponse(file_path if path and file_path.is_file() else _dist / "index.html")


def mount_frontend() -> bool:
    if not (_dist / "index.html").is_file():
        return False
    app.mount("/assets", StaticFiles(directory=_dist / "assets"), name="assets")
    app.add_api_route("/{path:path}", spa, include_in_schema=False)
    return True


_frontend_mounted = mount_frontend()


if __name__ == "__main__":
    import uvicorn

    frontend_dir = _BACKEND_DIR.parent / "frontend"
    build_command = ["cmd", "/c", "npm", "run", "build"] if os.name == "nt" else ["npm", "run", "build"]
    subprocess.run(build_command, cwd=frontend_dir, check=True)
    if not _frontend_mounted:
        _frontend_mounted = mount_frontend()
    if not _frontend_mounted:
        raise RuntimeError(f"Frontend build did not create {_dist / 'index.html'}")

    print("Open http://127.0.0.1:8000/action-board")
    uvicorn.run(app, host="127.0.0.1", port=8000)
