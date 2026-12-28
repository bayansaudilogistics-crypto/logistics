from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_session
from app.models import AirShipment, SeaShipment
from app.services import board, dates
from app.services.views import air_view, load_alert_settings, load_gha_map, sea_view

router = APIRouter(prefix="/api", tags=["banner, action board, dashboard"])


async def _all_views(session: AsyncSession, include_archived: bool):
    today, cfg, gha = dates.today(), await load_alert_settings(session), await load_gha_map(session)
    q_s, q_a = select(SeaShipment).order_by(SeaShipment.sort_index), select(AirShipment).order_by(AirShipment.sort_index)
    if not include_archived:
        q_s, q_a = q_s.where(SeaShipment.archived.is_(False)), q_a.where(AirShipment.archived.is_(False))
    sea = [sea_view(r, today, cfg) for r in (await session.execute(q_s)).scalars().all()]
    air = [air_view(r, today, cfg, gha) for r in (await session.execute(q_a)).scalars().all()]
    return sea, air, today


@router.get("/summary")
async def summary(session: AsyncSession = Depends(get_session)):
    """Counts for the sticky ⚠ ACTION NEEDED banner."""
    sea, air, today = await _all_views(session, False)
    return board.banner([s for s in sea if not s.is_closed], [a for a in air if not a.is_closed], today)


@router.get("/action-board")
async def action_board(session: AsyncSession = Depends(get_session)):
    sea, air, today = await _all_views(session, False)
    return board.action_board(sea, air, today)


@router.get("/dashboard")
async def dashboard(session: AsyncSession = Depends(get_session)):
    sea, air, today = await _all_views(session, True)      # archive counts towards totals
    return board.dashboard(sea, air, today)


@router.get("/pods/{name}")
async def get_pod(name: str):
    path = (Path(settings.pod_dir) / name).resolve()
    if path.parent != Path(settings.pod_dir).resolve() or not path.is_file():
        raise HTTPException(404, "POD not found")
    return FileResponse(path, media_type="application/pdf", filename=name)
