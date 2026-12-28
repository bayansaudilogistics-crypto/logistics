"""Background jobs (APScheduler, Riyadh time).

 06:00  daily  - sort both trackers by ETA, archive Closed jobs 7 days after empty return / delivery
 09:30  &  14:30 - Bayan-overdue alerts  (subject: BL // ETA // Consignee – NO BAYAN)
"""
import logging

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger

from app.config import settings
from app.database import SessionLocal
from app.services import notifier, shipments

log = logging.getLogger("scheduler")


async def daily_maintenance() -> dict:
    async with SessionLocal() as s:
        sea, air = await shipments.arrange_sea(s), await shipments.arrange_air(s)
        archived = await shipments.archive_closed(s)
        await shipments.arrange_sea(s); await shipments.arrange_air(s)      # re-sort after rows left the active set
    log.info("daily maintenance: arranged sea=%s air=%s archived=%s", sea, air, archived)
    return {"arranged": {"sea": sea, "air": air}, "archived": archived}


async def bayan_alerts() -> int:
    async with SessionLocal() as s:
        n = await notifier.send_bayan_alerts(s)
    log.info("bayan alerts: %s shipment(s)", n)
    return n


def build_scheduler() -> AsyncIOScheduler:
    sched = AsyncIOScheduler(timezone=settings.timezone)
    sched.add_job(daily_maintenance, CronTrigger(hour=6, minute=0), id="daily_maintenance", replace_existing=True)
    for hh, mm in ((9, 30), (14, 30)):
        sched.add_job(bayan_alerts, CronTrigger(day_of_week=settings.bayan_alert_days, hour=hh, minute=mm),
                      id=f"bayan_alerts_{hh}{mm}", replace_existing=True)
    return sched
