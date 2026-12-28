"""Write-side business rules shared by the routers and the scheduler."""
from __future__ import annotations

import datetime as dt
import re

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models import AirShipment, AwbPrefix, Consignee, SeaContainer, SeaShipment
from app.schemas import CONTAINER_RE, norm_container
from app.services import dates
from app.services.pod_pdf import make_air_pod, make_sea_pod
from app.services.status_engine import air_status, sea_closed_reference_date, sea_status


# ───────────────────────── helpers ─────────────────────────
def duplicate_409(kind: str, identifier: str, existing_id: int, archived: bool) -> HTTPException:
    label = "BL No" if kind == "sea" else "AWB No"
    where = "in the archive (closed jobs)" if archived else "in the tracker"
    return HTTPException(409, detail={
        "code": "duplicate", "kind": kind, "identifier": identifier, "existing_id": existing_id, "archived": archived,
        "message": f"{label} {identifier} already exists {where}.",
    })


async def _check_consignee(session: AsyncSession, consignee_id: int | None) -> None:
    if consignee_id is not None and await session.get(Consignee, consignee_id) is None:
        raise HTTPException(422, f"Unknown consignee_id {consignee_id}")


async def next_sort_index(session: AsyncSession, model) -> int:
    return ((await session.execute(select(func.max(model.sort_index)))).scalar() or 0) + 1


async def next_sea_jop(session: AsyncSession) -> str:
    rows = (await session.execute(select(SeaShipment.jop))).scalars().all()
    highest = 0
    for value in rows:
        match = re.fullmatch(r"JOP-(\d+)", value or "", re.IGNORECASE)
        if match:
            highest = max(highest, int(match.group(1)))
    return f"JOP-{highest + 1:03d}"


async def next_air_jop(session: AsyncSession) -> str:
    rows = (await session.execute(select(AirShipment.jop))).scalars().all()
    highest = 0
    for value in rows:
        match = re.fullmatch(r"JOP-A(\d+)", value or "", re.IGNORECASE)
        if match:
            highest = max(highest, int(match.group(1)))
    return f"JOP-A{highest + 1:02d}"


async def _find_dup_bl(session, bl_no: str, exclude_id: int | None = None):
    q = select(SeaShipment).where(func.upper(SeaShipment.bl_no) == bl_no.upper())
    if exclude_id:
        q = q.where(SeaShipment.id != exclude_id)
    return (await session.execute(q)).scalars().first()


async def _find_dup_awb(session, awb: str, exclude_id: int | None = None):
    q = select(AirShipment).where(AirShipment.mawb_hawb_no == awb)
    if exclude_id:
        q = q.where(AirShipment.id != exclude_id)
    return (await session.execute(q)).scalars().first()


async def _open_container_numbers(session: AsyncSession) -> dict[str, str]:
    """Real container numbers currently in open (non-archived) BLs -> BL no."""
    q = (select(SeaContainer.container_no, SeaShipment.bl_no).join(SeaShipment)
         .where(SeaShipment.archived.is_(False), SeaContainer.container_no.notin_(("TBA", "LCL"))))
    return {c: bl for c, bl in (await session.execute(q)).all()}


# ───────────────────────── sea ─────────────────────────
async def create_sea(session: AsyncSession, data: dict) -> SeaShipment:
    container_no = data.pop("container_no", "TBA")
    bl_no = data.pop("bl_no")
    data.pop("jop", None)
    if (dup := await _find_dup_bl(session, bl_no)):
        raise duplicate_409("sea", bl_no, dup.id, dup.archived)
    await _check_consignee(session, data.get("consignee_id"))
    if container_no not in ("TBA", "LCL") and container_no in (taken := await _open_container_numbers(session)):
        raise HTTPException(409, detail={"code": "duplicate_container", "message": f"Container {container_no} is already on BL {taken[container_no]}."})
    sh = SeaShipment(bl_no=bl_no, jop=await next_sea_jop(session), sort_index=await next_sort_index(session, SeaShipment), **data)
    _apply_sea_triggers(sh, {"bayan_no", "manifested"} & {k for k, v in data.items() if v}, set(data))
    sh.containers = [SeaContainer(container_no=container_no, position=0)]
    session.add(sh)
    await session.commit()
    await session.refresh(sh)
    return sh


def _apply_sea_triggers(sh: SeaShipment, changed: set[str], provided: set[str], was_bayan: bool = False) -> None:
    today = dates.today()
    # Entering Bayan No. auto-fills Bayan Issued Date = today (still editable afterwards)
    if "bayan_no" in changed and sh.bayan_no and not was_bayan and "bayan_issued_date" not in provided and not sh.bayan_issued_date:
        sh.bayan_issued_date = today
    # Becoming 'Manifested' stamps the manifest date
    if "manifested" in changed and sh.manifested == "Manifested" and not sh.manifest_date and "manifest_date" not in provided:
        sh.manifest_date = today


async def update_sea(session: AsyncSession, sh: SeaShipment, data: dict) -> SeaShipment:
    if "bl_no" in data:
        new_bl = (data["bl_no"] or "").strip().upper()
        if not new_bl:
            raise HTTPException(422, "BL No cannot be empty")
        if (dup := await _find_dup_bl(session, new_bl, exclude_id=sh.id)):
            raise duplicate_409("sea", new_bl, dup.id, dup.archived)
        data["bl_no"] = new_bl
    if "consignee_id" in data:
        await _check_consignee(session, data["consignee_id"])
    was_bayan = bool((sh.bayan_no or "").strip())
    for k, v in data.items():
        setattr(sh, k, v)
    _apply_sea_triggers(sh, set(data), set(data), was_bayan)
    await session.commit()
    await session.refresh(sh)
    return sh


async def update_sea_container(session: AsyncSession, c: SeaContainer, data: dict) -> tuple[SeaContainer, bool]:
    """Returns (container, pod_generated). Setting 'Pullout from Port' auto-generates the Waybill / POD."""
    sh = await session.get(SeaShipment, c.shipment_id)
    if "container_no" in data and data["container_no"] is not None:
        new = data["container_no"]
        if new not in ("TBA", "LCL") and new != c.container_no:
            taken = await _open_container_numbers(session)
            if new in taken:
                raise HTTPException(409, detail={"code": "duplicate_container", "message": f"Container {new} is already on BL {taken[new]}."})
    had_pullout = bool(c.pullout_from_port_date)
    for k, v in data.items():
        if k == "container_no" and v is None:
            continue
        setattr(c, k, v)
    pod = False
    if c.pullout_from_port_date and not had_pullout:
        c.pod_url = make_sea_pod(sh, c)
        pod = True
    await session.commit()
    await session.refresh(c)
    return c, pod


def parse_container_text(text: str) -> list[str]:
    return [t for t in re.split(r"[,\n;\t ]+", text or "") if t.strip()]


async def add_containers(session: AsyncSession, sh: SeaShipment, text: str) -> dict:
    """Paste-list add: validates format, blocks duplicates, fills TBA slots first, appends the rest."""
    rejected, accepted, seen = [], [], set()
    taken = await _open_container_numbers(session)
    for raw in parse_container_text(text):
        try:
            cn = norm_container(raw)
        except ValueError:
            rejected.append({"value": raw, "reason": "wrong format (4 letters + 7 digits)"}); continue
        if cn in ("TBA", "LCL"):
            rejected.append({"value": raw, "reason": "placeholder - not a container number"}); continue
        if cn in seen:
            rejected.append({"value": cn, "reason": "duplicate in the pasted list"}); continue
        if cn in taken:
            rejected.append({"value": cn, "reason": "already in the tracker" + ("" if taken[cn] == sh.bl_no else f" (BL {taken[cn]})")}); continue
        seen.add(cn); accepted.append(cn)

    filled, added = [], []
    tba_slots = [c for c in sh.containers if c.container_no == "TBA"]
    for cn in accepted:
        if tba_slots:
            tba_slots.pop(0).container_no = cn
            filled.append(cn)
        else:
            added.append(cn)
    pos = max((c.position for c in sh.containers), default=-1)
    for cn in added:
        pos += 1
        sh.containers.append(SeaContainer(container_no=cn, position=pos))
    await session.commit()
    await session.refresh(sh)
    return {"filled_tba": filled, "added": added, "rejected": rejected}


# ───────────────────────── air ─────────────────────────
async def _gha_for(session: AsyncSession, awb: str) -> str | None:
    row = await session.get(AwbPrefix, awb[:3])
    return row.gha if row else None


async def create_air(session: AsyncSession, data: dict) -> AirShipment:
    awb = data.pop("mawb_hawb_no")
    data.pop("jop", None)
    if (dup := await _find_dup_awb(session, awb)):
        raise duplicate_409("air", awb, dup.id, dup.archived)
    await _check_consignee(session, data.get("consignee_id"))
    a = AirShipment(mawb_hawb_no=awb, jop=await next_air_jop(session), gha=await _gha_for(session, awb), sort_index=await next_sort_index(session, AirShipment), **data)
    if a.bayan_no and not a.bayan_issued_date:
        a.bayan_issued_date = dates.today()
    session.add(a)
    await session.commit()
    await session.refresh(a)
    return a


async def update_air(session: AsyncSession, a: AirShipment, data: dict) -> tuple[AirShipment, bool]:
    if "mawb_hawb_no" in data and data["mawb_hawb_no"] is not None:
        if (dup := await _find_dup_awb(session, data["mawb_hawb_no"], exclude_id=a.id)):
            raise duplicate_409("air", data["mawb_hawb_no"], dup.id, dup.archived)
        a.gha = await _gha_for(session, data["mawb_hawb_no"])
    elif "mawb_hawb_no" in data:
        data.pop("mawb_hawb_no")
    if "consignee_id" in data:
        await _check_consignee(session, data["consignee_id"])
    was_bayan = bool((a.bayan_no or "").strip())
    had_collected = bool(a.cargo_collected_date)
    for k, v in data.items():
        setattr(a, k, v)
    if "bayan_no" in data and a.bayan_no and not was_bayan and "bayan_issued_date" not in data and not a.bayan_issued_date:
        a.bayan_issued_date = dates.today()
    pod = False
    if a.cargo_collected_date and not had_collected:       # air equivalent of "pullout": cargo leaves the GHA
        a.pod_url = make_air_pod(a)
        pod = True
    await session.commit()
    await session.refresh(a)
    return a, pod


# ───────────────────────── maintenance: arrange + archive ─────────────────────────
async def arrange_sea(session: AsyncSession) -> int:
    today = dates.today()
    rows = (await session.execute(select(SeaShipment).where(SeaShipment.archived.is_(False)))).scalars().all()
    key = lambda s: (sea_status(s, today) == "Closed", s.eta is None, s.eta or dt.date.max, s.id)   # noqa: E731
    for i, s in enumerate(sorted(rows, key=key), start=1):
        s.sort_index = i
    await session.commit()
    return len(rows)


async def arrange_air(session: AsyncSession) -> int:
    today = dates.today()
    rows = (await session.execute(select(AirShipment).where(AirShipment.archived.is_(False)))).scalars().all()
    key = lambda a: (air_status(a, today) == "Delivered", a.eta is None, a.eta or dt.date.max, a.id)   # noqa: E731
    for i, a in enumerate(sorted(rows, key=key), start=1):
        a.sort_index = i
    await session.commit()
    return len(rows)


async def archive_closed(session: AsyncSession) -> dict[str, int]:
    """Closed jobs move to the archive N days after the empty return / delivery date."""
    today, after = dates.today(), dt.timedelta(days=settings.archive_after_days)
    now = dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)
    n_sea = n_air = 0
    for s in (await session.execute(select(SeaShipment).where(SeaShipment.archived.is_(False)))).scalars().all():
        ref = sea_closed_reference_date(s)
        if sea_status(s, today) == "Closed" and ref and ref + after <= today:
            s.archived, s.archived_at, n_sea = True, now, n_sea + 1
    for a in (await session.execute(select(AirShipment).where(AirShipment.archived.is_(False)))).scalars().all():
        if air_status(a, today) == "Delivered" and a.delivered_to_client_date and a.delivered_to_client_date + after <= today:
            a.archived, a.archived_at, n_air = True, now, n_air + 1
    await session.commit()
    return {"sea": n_sea, "air": n_air}
