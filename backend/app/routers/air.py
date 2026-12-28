from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_session
from app.models import AirShipment
from app.schemas import AirShipmentCreate, AirShipmentOut, AirShipmentUpdate
from app.services import dates, shipments
from app.services.pod_pdf import make_air_pod
from app.services.views import air_view, load_alert_settings, load_gha_map

router = APIRouter(prefix="/api/air", tags=["air"])


class UpdateResult(BaseModel):
    shipment: AirShipmentOut
    pod_generated: bool = False
    pod_url: str | None = None


async def _get(session, aid) -> AirShipment:
    a = await session.get(AirShipment, aid)
    if not a:
        raise HTTPException(404, "AWB not found")
    return a


async def _view(session, a) -> AirShipmentOut:
    return air_view(a, dates.today(), await load_alert_settings(session), await load_gha_map(session))


@router.get("", response_model=list[AirShipmentOut])
async def list_air(include_closed: bool = False, archived: bool = False, session: AsyncSession = Depends(get_session)):
    rows = (await session.execute(select(AirShipment).where(AirShipment.archived.is_(archived))
                                  .order_by(AirShipment.sort_index, AirShipment.id))).scalars().all()
    today, cfg, gha = dates.today(), await load_alert_settings(session), await load_gha_map(session)
    views = [air_view(r, today, cfg, gha) for r in rows]
    return views if include_closed or archived else [v for v in views if not v.is_closed]


@router.post("", response_model=AirShipmentOut, status_code=201)
async def create_air(body: AirShipmentCreate, session: AsyncSession = Depends(get_session)):
    return await _view(session, await shipments.create_air(session, body.model_dump(exclude_unset=True) | {"mawb_hawb_no": body.mawb_hawb_no}))


@router.get("/next-jop")
async def next_jop(session: AsyncSession = Depends(get_session)):
    return {"jop": await shipments.next_air_jop(session)}


@router.patch("/{aid}", response_model=UpdateResult)
async def update_air(aid: int, body: AirShipmentUpdate, session: AsyncSession = Depends(get_session)):
    a, pod = await shipments.update_air(session, await _get(session, aid), body.model_dump(exclude_unset=True))
    return UpdateResult(shipment=await _view(session, a), pod_generated=pod, pod_url=a.pod_url)


@router.delete("/{aid}", status_code=204)
async def delete_air(aid: int, session: AsyncSession = Depends(get_session)):
    await session.delete(await _get(session, aid))
    await session.commit()


@router.post("/{aid}/pod", response_model=UpdateResult)
async def make_pod(aid: int, session: AsyncSession = Depends(get_session)):
    a = await _get(session, aid)
    a.pod_url = make_air_pod(a)
    await session.commit()
    return UpdateResult(shipment=await _view(session, a), pod_generated=True, pod_url=a.pod_url)


@router.post("/arrange")
async def arrange(session: AsyncSession = Depends(get_session)):
    return {"arranged": await shipments.arrange_air(session)}
