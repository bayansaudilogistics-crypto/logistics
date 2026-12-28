"""ORM rows -> API models with all computed (read-time) fields attached."""
from __future__ import annotations

import datetime as dt

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AirShipment, AlertSetting, AwbPrefix, SeaShipment
from app.schemas import AirShipmentOut, AlertOut, SeaContainerOut, SeaShipmentOut
from app.services.alert_engine import DEFAULT_SETTINGS, air_alerts, row_severity, sea_alerts
from app.services.status_engine import air_status, fasah_display, is_lcl, sea_stage, sea_status


async def load_alert_settings(session: AsyncSession) -> dict[str, int]:
    rows = (await session.execute(select(AlertSetting))).scalars().all()
    return {**DEFAULT_SETTINGS, **{r.key: r.value for r in rows}}


async def load_gha_map(session: AsyncSession) -> dict[str, str | None]:
    return {r.prefix: r.gha for r in (await session.execute(select(AwbPrefix))).scalars().all()}


def _alerts_out(alerts) -> list[AlertOut]:
    ordered = sorted(enumerate(alerts), key=lambda p: p[0])        # keep template join order
    return [AlertOut(kind=a.kind, text=a.text, severity=a.severity, priority=a.priority) for _, a in ordered]


def sea_view(sh: SeaShipment, today: dt.date, cfg: dict[str, int]) -> SeaShipmentOut:
    status = sea_status(sh, today)
    alerts = sea_alerts(sh, status, today, cfg)
    closed = status == "Closed"
    stage, pending = sea_stage(sh, status)
    out = SeaShipmentOut.model_validate(sh)
    first = sh.containers[0].container_no if sh.containers else ""
    extra = max(len(sh.containers) - 1, 0)
    c = sh.consignee
    return out.model_copy(update=dict(
        consignee_name_en=c.name_en if c else None,
        consignee_name_ar=c.name_ar if c else None,
        imp_no=c.importer_no if c else None,
        sales_person=c.sales_person if c else None,
        fasah_status_display=fasah_display(sh),
        status=status, is_closed=closed,
        alerts=_alerts_out(alerts),
        alert_text=" • ".join(a.text for a in alerts),
        row_severity=row_severity(alerts, closed),
        stage=stage, stage_pending=pending,
        containers=[SeaContainerOut.model_validate(x) for x in sh.containers],
        first_container_label=f"{first} (+{extra})" if extra else first,
        is_lcl=is_lcl(sh.no_of_units),
    ))


def air_view(a: AirShipment, today: dt.date, cfg: dict[str, int], gha_map: dict[str, str | None]) -> AirShipmentOut:
    status = air_status(a, today)
    alerts = air_alerts(a, status, today, cfg)
    closed = status == "Delivered"
    out = AirShipmentOut.model_validate(a)
    c = a.consignee
    prefix = (a.mawb_hawb_no or "")[:3]
    return out.model_copy(update=dict(
        gha=gha_map.get(prefix) or "Not in list",
        consignee_name_en=c.name_en if c else None,
        consignee_name_ar=c.name_ar if c else None,
        imp_no=c.importer_no if c else None,
        sales_person=c.sales_person if c else None,
        status=status, is_closed=closed,
        alerts=_alerts_out(alerts),
        alert_text=" • ".join(x.text for x in alerts),
        row_severity=row_severity(alerts, closed),
    ))
