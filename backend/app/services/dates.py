import datetime as dt
from zoneinfo import ZoneInfo

from app.config import settings


def today() -> dt.date:
    """'Today' in the business timezone (Riyadh). Honors FROZEN_TODAY for demos / tests."""
    if settings.frozen_today:
        return settings.frozen_today
    return dt.datetime.now(ZoneInfo(settings.timezone)).date()


def previous_workday(d: dt.date, weekend: tuple[int, ...] = (4, 5)) -> dt.date:
    """Excel WORKDAY.INTL(d, -1, 7): Friday(4) + Saturday(5) are the weekend."""
    d -= dt.timedelta(days=1)
    while d.weekday() in weekend:
        d -= dt.timedelta(days=1)
    return d
