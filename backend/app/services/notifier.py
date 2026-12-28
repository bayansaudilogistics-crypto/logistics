"""Bayan-overdue notifications (9:30 AM / 2:30 PM). One message per shipment:  BL // ETA // Consignee – NO BAYAN"""
from __future__ import annotations

import asyncio
import logging
import smtplib
from email.message import EmailMessage

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models import AirShipment, NotificationLog, SeaShipment
from app.services import dates
from app.services.status_engine import air_status, sea_status

log = logging.getLogger("notifier")


def _send_smtp(subject: str, body: str, recipients: list[str]) -> None:
    msg = EmailMessage()
    msg["From"], msg["To"], msg["Subject"] = settings.smtp_from, ", ".join(recipients), subject
    msg.set_content(body)
    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=30) as s:
        s.starttls()
        if settings.smtp_user:
            s.login(settings.smtp_user, settings.smtp_password)
        s.send_message(msg)


async def bayan_overdue_messages(session: AsyncSession) -> list[tuple[str, str]]:
    today = dates.today()
    out: list[tuple[str, str]] = []
    for s in (await session.execute(select(SeaShipment).where(SeaShipment.archived.is_(False)).order_by(SeaShipment.eta))).scalars():
        if s.eta and s.eta <= today and not (s.bayan_no or "").strip() \
                and sea_status(s, today) not in ("Pulled Out", "Partially Pulled Out", "Closed"):
            name = s.consignee.name_en if s.consignee else "—"
            out.append((f"{s.bl_no} // {s.eta:%d-%b-%Y} // {name} – NO BAYAN",
                        f"Sea BL {s.bl_no} (JOP {s.jop or '-'}) – ETA {s.eta:%d-%b-%Y} has passed and no Bayan No. is entered.\nConsignee: {name}"))
    for a in (await session.execute(select(AirShipment).where(AirShipment.archived.is_(False)).order_by(AirShipment.eta))).scalars():
        if a.eta and a.eta <= today and not (a.bayan_no or "").strip() and air_status(a, today) not in ("Collected", "Delivered"):
            name = a.consignee.name_en if a.consignee else "—"
            out.append((f"{a.mawb_hawb_no} // {a.eta:%d-%b-%Y} // {name} – NO BAYAN",
                        f"Air AWB {a.mawb_hawb_no} (JOP {a.jop or '-'}) – ETA {a.eta:%d-%b-%Y} has passed and no Bayan No. is entered.\nConsignee: {name}"))
    return out


async def send_bayan_alerts(session: AsyncSession) -> int:
    recipients = [r.strip() for r in settings.alert_recipients.split(",") if r.strip()]
    msgs = await bayan_overdue_messages(session)
    for subject, body in msgs:
        entry = NotificationLog(kind="bayan_overdue", subject=subject, recipients=", ".join(recipients))
        if settings.smtp_host and recipients:
            try:
                await asyncio.to_thread(_send_smtp, subject, body, recipients)
                entry.delivered = True
            except Exception as exc:       # keep going - one bad message must not stop the rest
                entry.error = str(exc)
                log.exception("alert email failed: %s", subject)
        else:
            log.info("[ALERT] %s", subject)
        session.add(entry)
    await session.commit()
    return len(msgs)
