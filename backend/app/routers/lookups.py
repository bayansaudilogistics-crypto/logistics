from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_session
from app.models import AirShipment, AlertSetting, AwbPrefix, Consignee, LookupList, SeaShipment
from app.schemas import AlertSettingOut, ConsigneeIn, ConsigneeOut

router = APIRouter(prefix="/api", tags=["lookups & settings"])


@router.get("/lookups")
async def lookups(session: AsyncSession = Depends(get_session)):
    """Everything the UI dropdowns need, in one call."""
    lists: dict[str, list[str]] = {}
    for r in (await session.execute(select(LookupList).order_by(LookupList.list_name, LookupList.sort_order, LookupList.id))).scalars():
        lists.setdefault(r.list_name, []).append(r.value)
    consignees = (await session.execute(select(Consignee).order_by(Consignee.name_en))).scalars().all()
    prefixes = (await session.execute(select(AwbPrefix).order_by(AwbPrefix.prefix))).scalars().all()
    settings_ = (await session.execute(select(AlertSetting))).scalars().all()
    return {
        "lists": lists,
        "consignees": [ConsigneeOut.model_validate(c) for c in consignees],
        "awb_prefixes": [{"prefix": p.prefix, "airline": p.airline, "airline_code": p.airline_code, "gha": p.gha} for p in prefixes],
        "alert_settings": [AlertSettingOut.model_validate(s) for s in settings_],
    }


class ListValue(BaseModel):
    value: str


@router.post("/lists/{list_name}", status_code=201)
async def add_list_value(list_name: str, body: ListValue, session: AsyncSession = Depends(get_session)):
    last = (await session.execute(select(LookupList.sort_order).where(LookupList.list_name == list_name).order_by(LookupList.sort_order.desc()))).scalars().first() or 0
    session.add(LookupList(list_name=list_name, value=body.value.strip(), sort_order=last + 1))
    try:
        await session.commit()
    except IntegrityError:
        raise HTTPException(409, "Value already exists in this list")
    return {"list_name": list_name, "value": body.value.strip()}


@router.delete("/lists/{list_name}/{value:path}", status_code=204)
async def delete_list_value(list_name: str, value: str, session: AsyncSession = Depends(get_session)):
    row = (await session.execute(select(LookupList).where(LookupList.list_name == list_name, LookupList.value == value))).scalars().first()
    if row:
        await session.delete(row)
        await session.commit()


@router.put("/lists/{list_name}/{value:path}", response_model=ListValue)
async def rename_list_value(list_name: str, value: str, body: ListValue, session: AsyncSession = Depends(get_session)):
    row = (await session.execute(select(LookupList).where(LookupList.list_name == list_name, LookupList.value == value))).scalars().first()
    if not row:
        raise HTTPException(404, "Dropdown value not found")
    new_value = body.value.strip()
    if not new_value:
        raise HTTPException(422, "Dropdown value is required")
    row.value = new_value
    try:
        await session.commit()
    except IntegrityError:
        raise HTTPException(409, "Value already exists in this list")
    return {"value": new_value}


@router.post("/consignees", response_model=ConsigneeOut, status_code=201)
async def create_consignee(body: ConsigneeIn, session: AsyncSession = Depends(get_session)):
    c = Consignee(**body.model_dump())
    session.add(c)
    try:
        await session.commit()
    except IntegrityError:
        raise HTTPException(409, "A consignee with this name already exists")
    return c


@router.put("/consignees/{cid}", response_model=ConsigneeOut)
async def update_consignee(cid: int, body: ConsigneeIn, session: AsyncSession = Depends(get_session)):
    c = await session.get(Consignee, cid)
    if not c:
        raise HTTPException(404)
    for k, v in body.model_dump().items():
        setattr(c, k, v)
    await session.commit()
    return c


@router.delete("/consignees/{cid}", status_code=204)
async def delete_consignee(cid: int, session: AsyncSession = Depends(get_session)):
    c = await session.get(Consignee, cid)
    if not c:
        raise HTTPException(404)
    sea = (await session.execute(select(SeaShipment).where(SeaShipment.consignee_id == cid))).scalars().all()
    air = (await session.execute(select(AirShipment).where(AirShipment.consignee_id == cid))).scalars().all()
    for row in sea:
        row.consignee_id = None
    for row in air:
        row.consignee_id = None
    await session.delete(c)
    await session.commit()


class SettingValue(BaseModel):
    value: int


@router.put("/alert-settings/{key}", response_model=AlertSettingOut)
async def set_alert_setting(key: str, body: SettingValue, session: AsyncSession = Depends(get_session)):
    s = await session.get(AlertSetting, key)
    if not s:
        raise HTTPException(404, "Unknown setting")
    s.value = body.value
    await session.commit()
    return s


class AwbPrefixIn(BaseModel):
    prefix: str
    airline: str | None = None
    airline_code: str | None = None
    gha: str | None = None


@router.post("/awb-prefixes", status_code=201)
async def upsert_awb_prefix(body: AwbPrefixIn, session: AsyncSession = Depends(get_session)):
    """Add / update an AWB prefix -> airline / GHA row (drives the Air `GHA (auto)` column)."""
    prefix = body.prefix.strip()
    if not (prefix.isdigit() and len(prefix) == 3):
        raise HTTPException(422, "Prefix must be 3 digits")
    row = await session.get(AwbPrefix, prefix) or AwbPrefix(prefix=prefix)
    row.airline, row.airline_code, row.gha = body.airline, body.airline_code, body.gha
    session.add(row)
    await session.commit()
    return {"prefix": prefix}


@router.delete("/awb-prefixes/{prefix}", status_code=204)
async def delete_awb_prefix(prefix: str, session: AsyncSession = Depends(get_session)):
    row = await session.get(AwbPrefix, prefix)
    if row:
        await session.delete(row)
        await session.commit()
