"""Alert (auto) + risk engine.

Alerts are emitted in the same order the template's `Alert (auto)` column joins them, so the
"main issue (+N more)" shown on the Action Board is identical.

Severity (row colour):  red   = urgent / cost running      amber = follow-up due
Priority (sort):        -1 NEW broker notification  <  0 red  <  1 amber
"""
from __future__ import annotations

import datetime as dt
import re
from dataclasses import dataclass

from app.services.status_engine import _t, is_lcl

DOCS_MISSING_RE = re.compile(r"Awaiting Docs|Regulatory Docs|Docs Incomplete")
CUSTOMS_HOLD_RE = re.compile(r"On Hold|Inspection")
NOT_MANIFESTED_WINDOW_DAYS = 2      # "ETA within 2 days - not manifested yet"
SEA_DOCS_WINDOW_DAYS = 3
AIR_DOCS_WINDOW_DAYS = 2
AIR_STORAGE_RISK_DAYS = 3           # template: strictly MORE than 3 days at the airport

DEFAULT_SETTINGS = {
    "bayan_overdue_days": 0,
    "demurrage_risk_days": 3,
    "not_ready_pullout_days": 4,
    "lcl_bayan_overdue_days": 9,
}


@dataclass
class Alert:
    kind: str
    text: str
    severity: str     # red | amber
    priority: int


def _a(kind, text, severity, priority=None) -> Alert:
    return Alert(kind, text, severity, priority if priority is not None else (0 if severity == "red" else 1))


def sea_alerts(sh, status: str, today: dt.date, cfg: dict[str, int]) -> list[Alert]:
    cfg = {**DEFAULT_SETTINGS, **cfg}
    if status == "Closed":
        return []
    out: list[Alert] = []
    eta, lcl = sh.eta, is_lcl(sh.no_of_units)
    finished = status in ("Pulled Out", "Closed")          # NB: 'Partially Pulled Out' is still at risk
    bayan = _t(sh.bayan_no)

    # 1. Broker / manifest
    if sh.manifested == "Manifested" and not bayan:
        if sh.docs_with_broker == "Yes":
            md = sh.manifest_date
            if md == today:
                out.append(_a("manifest_new", "NEW - Manifested, docs with broker - notify broker", "red", -1))
            elif md:
                out.append(_a("manifest_broker", f"Docs with broker - Bayan pending, manifested {(today - md).days} day(s) ago", "red"))
            else:
                out.append(_a("manifest_broker", "Docs with broker - Bayan pending", "red"))
        else:
            out.append(_a("manifest_ready", "Manifested - ready for Bayan", "amber"))

    # 2. Not manifested near ETA
    if eta and (eta - today).days <= NOT_MANIFESTED_WINDOW_DAYS and sh.manifested != "Manifested" \
            and status in ("In Transit", "Arrived - D/O Pending"):
        out.append(_a("not_manifested", "ETA within 2 days - not manifested yet", "amber"))

    # 3. Bayan overdue (LCL has its own, longer threshold)
    threshold = cfg["lcl_bayan_overdue_days"] if lcl else cfg["bayan_overdue_days"]
    if eta and (today - eta).days >= threshold and not bayan and not finished:
        out.append(_a("bayan_overdue", f"Bayan not issued - {(today - eta).days} day(s) after ETA", "amber"))

    # 4. Demurrage risk
    if lcl:
        bd = sh.bayan_issued_date
        if bd and today >= bd - dt.timedelta(days=1) and not finished:
            start = bd - dt.timedelta(days=1)
            out.append(_a("demurrage", f"Demurrage risk - LCL day {(today - bd).days + 2} (started {start:%d-%b}, day before Bayan), not pulled out", "red"))
    elif eta and (today - eta).days >= cfg["demurrage_risk_days"] and not finished:
        out.append(_a("demurrage", f"Demurrage risk - day {(today - eta).days} since ETA, not pulled out", "red"))

    # 5. Not ready for pullout
    bd = sh.bayan_issued_date
    if bd and (today - bd).days >= cfg["not_ready_pullout_days"] and not finished:
        pending = []
        if _t(sh.fasah_status) not in ("Delivery Pending", "Fully Released"):
            pending.append("FASAH")
        if not sh.duty_fees_paid_date:
            pending.append("Duty")
        if _t(sh.terminal_invoice) != "Paid":
            pending.append("Terminal invoice")
        if pending:
            out.append(_a("not_ready", f"Not ready for pullout - {(today - bd).days} days after Bayan (pending: {', '.join(pending)})", "amber"))

    # 6. D/O not collected
    if eta and eta < today and not sh.do_collected_date:
        out.append(_a("do_not_collected", "Arrived - D/O not collected", "amber"))

    # 7. Docs missing
    if eta and eta <= today + dt.timedelta(days=SEA_DOCS_WINDOW_DAYS) and DOCS_MISSING_RE.search(_t(sh.pre_alert_status)):
        out.append(_a("docs_missing", "Docs missing - ETA within 3 days", "amber"))

    # 8. Holds / detention / empty return
    if _t(sh.shipping_line_status) == "On Hold - Line":
        out.append(_a("line_hold", "Shipping line hold", "red"))
    if CUSTOMS_HOLD_RE.search(_t(sh.fasah_status)):
        out.append(_a("customs_hold", f"Customs: {_t(sh.fasah_status)}", "red"))
    if _t(sh.detention_extension) == "Detention Running":
        out.append(_a("detention", "Detention running", "red"))
    overdue = sum(1 for c in sh.containers if c.last_return_date and c.last_return_date < today
                  and not c.empty_return_date and _t(c.empty_cntr_status) != "Returned")
    if overdue:
        out.append(_a("empty_return", f"Empty return overdue - {overdue} cntr(s) past last return date", "red"))
    return out


def air_alerts(a, status: str, today: dt.date, cfg: dict[str, int]) -> list[Alert]:
    cfg = {**DEFAULT_SETTINGS, **cfg}
    if status == "Delivered":
        return []
    out: list[Alert] = []
    eta = a.eta
    if eta and eta <= today + dt.timedelta(days=AIR_DOCS_WINDOW_DAYS) and DOCS_MISSING_RE.search(_t(a.pre_alert_status)):
        out.append(_a("docs_missing", "Docs missing - ETA within 2 days", "amber"))
    if eta and (today - eta).days >= cfg["bayan_overdue_days"] and not _t(a.bayan_no) and status != "Collected":
        out.append(_a("bayan_overdue", f"Bayan not issued - {(today - eta).days} day(s) after ETA", "amber"))
    if CUSTOMS_HOLD_RE.search(_t(a.fasah_status)):
        out.append(_a("customs_hold", f"Customs: {_t(a.fasah_status)}", "red"))
    if eta and (today - eta).days > AIR_STORAGE_RISK_DAYS and status != "Collected":
        out.append(_a("storage_risk", f"Storage risk - day {(today - eta).days} at airport, not collected", "red"))
    if _t(a.cargo_status) == "No Location" and re.search(r"Released|Ready|GHA Paid", status):
        out.append(_a("gha_no_location", "GHA: no location yet", "amber"))
    if status == "Ready at Loading Point":
        out.append(_a("ready_loading", "Ready at loading point - arrange collection", "amber"))
    return out


def row_severity(alerts: list[Alert], closed: bool) -> str:
    if closed:
        return "closed"
    if any(x.severity == "red" for x in alerts):
        return "red"
    return "amber" if alerts else "ok"


def main_issue(alerts: list[Alert]) -> tuple[str, int]:
    """(key issue, number of further alerts) - first red alert in join order, else the first alert."""
    if not alerts:
        return "", 0
    key = next((x for x in alerts if x.severity == "red"), alerts[0])
    return key.text, len(alerts) - 1
