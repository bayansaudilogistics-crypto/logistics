import datetime as dt

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_session
from app.models import SeaContainer, SeaShipment
from app.schemas import (BulkContainersIn, BulkContainersResult, SeaContainerIn, SeaShipmentCreate, SeaShipmentOut,
                         SeaShipmentUpdate)
from app.services import dates, fasah, shipments
from app.services.pod_pdf import make_sea_pod
from app.services.views import load_alert_settings, sea_view

router = APIRouter(prefix="/api/sea", tags=["sea"])


class UpdateResult(BaseModel):
    shipment: SeaShipmentOut
    pod_generated: bool = False
    pod_url: str | None = None


async def _get(session: AsyncSession, sid: int) -> SeaShipment:
    sh = await session.get(SeaShipment, sid)
    if not sh:
        raise HTTPException(404, "BL not found")
    return sh


async def _view(session, sh) -> SeaShipmentOut:
    return sea_view(sh, dates.today(), await load_alert_settings(session))


@router.get("", response_model=list[SeaShipmentOut])
async def list_sea(include_closed: bool = False, archived: bool = False, session: AsyncSession = Depends(get_session)):
    """Tracker rows in sheet order. `include_closed=false` hides Closed jobs (the 'Hide / Show Closed Jobs' toggle)."""
    rows = (await session.execute(select(SeaShipment).where(SeaShipment.archived.is_(archived))
                                  .order_by(SeaShipment.sort_index, SeaShipment.id))).scalars().all()
    today, cfg = dates.today(), await load_alert_settings(session)
    views = [sea_view(r, today, cfg) for r in rows]
    return views if include_closed or archived else [v for v in views if not v.is_closed]


@router.post("", response_model=SeaShipmentOut, status_code=201)
async def create_sea(body: SeaShipmentCreate, session: AsyncSession = Depends(get_session)):
    sh = await shipments.create_sea(session, body.model_dump(exclude_unset=True) | {"bl_no": body.bl_no, "container_no": body.container_no})
    return await _view(session, sh)


@router.get("/next-jop")
async def next_jop(session: AsyncSession = Depends(get_session)):
    return {"jop": await shipments.next_sea_jop(session)}


@router.patch("/{sid}", response_model=UpdateResult)
async def update_sea(sid: int, body: SeaShipmentUpdate, session: AsyncSession = Depends(get_session)):
    sh = await shipments.update_sea(session, await _get(session, sid), body.model_dump(exclude_unset=True))
    return UpdateResult(shipment=await _view(session, sh))


@router.delete("/{sid}", status_code=204)
async def delete_sea(sid: int, session: AsyncSession = Depends(get_session)):
    await session.delete(await _get(session, sid))
    await session.commit()


@router.post("/{sid}/containers/bulk", response_model=BulkContainersResult)
async def add_containers(sid: int, body: BulkContainersIn, session: AsyncSession = Depends(get_session)):
    """➕ Add Containers to Selected BL - paste comma / newline separated numbers."""
    sh = await _get(session, sid)
    result = await shipments.add_containers(session, sh, body.text)
    return BulkContainersResult(shipment=await _view(session, sh), **result)


@router.patch("/containers/{cid}", response_model=UpdateResult)
async def update_container(cid: int, body: SeaContainerIn, session: AsyncSession = Depends(get_session)):
    c = await session.get(SeaContainer, cid)
    if not c:
        raise HTTPException(404, "Container not found")
    c, pod = await shipments.update_sea_container(session, c, body.model_dump(exclude_unset=True))
    sh = await _get(session, c.shipment_id)
    await session.refresh(sh)
    return UpdateResult(shipment=await _view(session, sh), pod_generated=pod, pod_url=c.pod_url)


@router.delete("/containers/{cid}", response_model=SeaShipmentOut)
async def delete_container(cid: int, session: AsyncSession = Depends(get_session)):
    c = await session.get(SeaContainer, cid)
    if not c:
        raise HTTPException(404)
    sh = await _get(session, c.shipment_id)
    if len(sh.containers) <= 1:
        raise HTTPException(409, "A BL needs at least one container row - set it to TBA instead")
    await session.delete(c)
    await session.commit()
    await session.refresh(sh)
    return await _view(session, sh)


@router.post("/containers/{cid}/pod", response_model=UpdateResult)
async def make_pod(cid: int, session: AsyncSession = Depends(get_session)):
    """'Make POD' toolbar button: (re)generate the Waybill / POD PDF for one container row."""
    c = await session.get(SeaContainer, cid)
    if not c:
        raise HTTPException(404, "Container not found")
    sh = await _get(session, c.shipment_id)
    c.pod_url = make_sea_pod(sh, c)
    await session.commit()
    await session.refresh(sh)
    return UpdateResult(shipment=await _view(session, sh), pod_generated=True, pod_url=c.pod_url)


@router.post("/arrange")
async def arrange(session: AsyncSession = Depends(get_session)):
    """'Arrange by ETA Now': open jobs on top (ETA ascending), closed at the bottom."""
    return {"arranged": await shipments.arrange_sea(session)}


@router.post("/check-manifests")
async def check_manifests(session: AsyncSession = Depends(get_session)):
    """'Check Manifests on FASAH': BLs with ETA <= today+2 that are not yet manifested."""
    today, client = dates.today(), fasah.get_client()
    rows = (await session.execute(select(SeaShipment).where(SeaShipment.archived.is_(False), SeaShipment.eta.is_not(None),
                                                            SeaShipment.eta <= today + dt.timedelta(days=2)))).scalars().all()
    checked, updated, errors = 0, [], []
    for sh in rows:
        if sh.manifested == "Manifested":
            continue
        checked += 1
        try:
            res = await client.lookup(sh.bl_no, sh.eta)
        except Exception as exc:                       # one failing BL must not abort the batch
            errors.append({"bl_no": sh.bl_no, "error": str(exc)}); continue
        if res.manifested:
            sh.manifested, sh.manifest_date = "Manifested", res.manifest_date or today
            updated.append(sh.bl_no)
        elif sh.manifested is None:
            sh.manifested = "Not Manifested"
    await session.commit()
    return {"checked": checked, "updated": updated, "errors": errors}
