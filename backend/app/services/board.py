"""Aggregations behind the banner, Action Board and Dashboard.
Everything works on already-built `SeaShipmentOut` / `AirShipmentOut` views."""
from __future__ import annotations

import datetime as dt
import re
from collections import defaultdict

from app.schemas import AWB_RE, CONTAINER_RE, AirShipmentOut, SeaShipmentOut
from app.services.alert_engine import main_issue
from app.services.dates import previous_workday
from app.services.status_engine import STAGES

PREALERT_MEANING = {
    "Pre-alert Email Sent": "Pre-alert sent – waiting for documents",
    "Awaiting Docs from Cnee": "Chase consignee for original documents",
    "Regulatory Docs Awaited": "Certificates / permits still pending",
    "Docs Incomplete - Follow Up": "Documents received but incomplete – follow up",
    "Docs Complete": "Documents ready – proceed to Bayan",
    "Not updated": "Pre-alert status empty – update the tracker",
}
PREALERT_ORDER = list(PREALERT_MEANING)


def _kinds(v) -> set[str]:
    return {a.kind for a in v.alerts}


def _ident(v) -> str:
    return v.bl_no if isinstance(v, SeaShipmentOut) else v.mawb_hawb_no


def _mode(v) -> str:
    return "Sea" if isinstance(v, SeaShipmentOut) else "Air"


def _sales(v) -> str:
    return v.sales_person or "Unassigned"


def _first_line(name: str | None) -> str:
    return name or ""


# ───────────────────────── banner + KPI cards ─────────────────────────
KPI_DEFS = [
    # key, title, subtitle, matcher(view) -> bool
    ("bayan_overdue", "🔴 Bayan Overdue", "ETA reached – no Bayan (LCL: after 9 days)", lambda v: "bayan_overdue" in _kinds(v)),
    ("demurrage", "⚓ Demurrage Risk", "3+ days after ETA · LCL: from day before Bayan", lambda v: "demurrage" in _kinds(v)),
    ("not_ready", "⛔ Not Ready to Pull Out", "FASAH / duty / terminal pending", lambda v: "not_ready" in _kinds(v)),
    ("empty_return", "📦 Empty Return Overdue", "past the last free return date", lambda v: "empty_return" in _kinds(v)),
    ("detention", "⏱ Detention Running", "shipping line detention", lambda v: "detention" in _kinds(v)),
    ("storage_risk", "✈ Air Storage Risk", "3+ days at airport, not collected", lambda v: "storage_risk" in _kinds(v)),
]


def recently_manifested(sea: list[SeaShipmentOut], today: dt.date) -> list[SeaShipmentOut]:
    """Manifest date on the last working day (Sun–Thu week) or today."""
    since = previous_workday(today)
    return [s for s in sea if s.manifest_date and s.manifest_date >= since and not s.is_closed]


def banner(sea: list[SeaShipmentOut], air: list[AirShipmentOut], today: dt.date) -> dict:
    def n(views, kind):
        return sum(1 for v in views if kind in _kinds(v))
    return {
        "bayan_overdue": n(sea, "bayan_overdue") + n(air, "bayan_overdue"),
        "demurrage_risk": n(sea, "demurrage"),
        "not_ready": n(sea, "not_ready"),
        "empty_return": n(sea, "empty_return"),
        "detention": n(sea, "detention"),
        "air_storage_risk": n(air, "storage_risk"),
        "recently_manifested": len(recently_manifested(sea, today)),
        "sea": {k: n(sea, kk) for k, kk in (("bayan_overdue", "bayan_overdue"), ("demurrage_risk", "demurrage"),
                                             ("not_ready", "not_ready"), ("empty_return", "empty_return"))},
        "air": {"bayan_overdue": n(air, "bayan_overdue"), "storage_risk": n(air, "storage_risk")},
    }


# ───────────────────────── Action Board ─────────────────────────
def data_health(sea: list[SeaShipmentOut], air: list[AirShipmentOut]) -> dict:
    no_cons = sum(1 for v in [*sea, *air] if v.consignee_id is None)
    no_imp = sum(1 for v in [*sea, *air] if v.consignee_id is not None and not v.imp_no)
    bad_cntr = sum(1 for s in sea for c in s.containers if not CONTAINER_RE.match(c.container_no or ""))
    bad_awb = sum(1 for a in air if not AWB_RE.match(a.mawb_hawb_no or ""))
    no_eta = sum(1 for v in [*sea, *air] if v.eta is None and not v.is_closed)
    parts = []
    if no_cons: parts.append(f"{no_cons} job(s) without consignee")
    if no_imp: parts.append(f"{no_imp} job(s) without IMP No. (add the number in Lists)")
    if bad_cntr: parts.append(f"{bad_cntr} container no. in wrong format")
    if bad_awb: parts.append(f"{bad_awb} AWB no. in wrong format")
    if no_eta: parts.append(f"{no_eta} job(s) without ETA")
    total = no_cons + no_imp + bad_cntr + bad_awb + no_eta
    msg = ("🩺 DATA HEALTH: ✓ all good – consignees, IMP Nos., container / AWB formats and ETAs are clean" if not total
           else f"🩺 DATA HEALTH: ⚠ {total} to fix  →  " + "   ·   ".join(parts))
    return {"ok": total == 0, "total": total, "message": msg,
            "missing_consignee": no_cons, "missing_imp_no": no_imp, "bad_container": bad_cntr, "bad_awb": bad_awb, "missing_eta": no_eta}


def action_board(sea: list[SeaShipmentOut], air: list[AirShipmentOut], today: dt.date) -> dict:
    open_sea = [s for s in sea if not s.is_closed]
    open_air = [a for a in air if not a.is_closed]
    allv = [*open_sea, *open_air]

    # KPI cards (count + the BL / AWB numbers behind each card)
    kpis = []
    for key, title, sub, fn in KPI_DEFS:
        hits = [v for v in allv if fn(v)]
        kpis.append({"key": key, "title": title, "subtitle": sub, "count": len(hits),
                     "items": [{"identifier": _ident(v), "mode": _mode(v)} for v in hits]})
    rm = recently_manifested(open_sea, today)
    kpis.append({"key": "recently_manifested", "title": "📣 Recently Manifested",
                 "subtitle": "last working day & today · red = docs already with broker", "count": len(rm),
                 "items": [{"identifier": s.bl_no, "mode": "Sea", "red": s.docs_with_broker == "Yes"} for s in rm]})
    docs_with_broker = sum(1 for s in open_sea if any(a.kind.startswith("manifest_") and a.severity == "red" for a in s.alerts))
    total_items = sum(k["count"] for k in kpis if k["key"] != "recently_manifested") + docs_with_broker
    headline = (f"🚨 TODAY'S ALERTS · {today:%A, %d %b %Y} · "
                + ("all clear – nothing urgent ✓" if total_items == 0 else f"{total_items} item(s) need action today"))

    # Action Needed table (NEW first, then red, then amber; stable inside each group)
    rows = []
    for v in allv:
        if not v.alerts:
            continue
        issue, more = main_issue(v.alerts)
        top = min(a.priority for a in v.alerts)
        key_alert = next((a for a in v.alerts if a.severity == "red"), v.alerts[0])
        prio = -1 if key_alert.priority == -1 else (0 if key_alert.severity == "red" else 1)
        rows.append({"id": v.id, "identifier": _ident(v), "mode": _mode(v), "consignee": v.consignee_name_en or "",
                     "sales_person": _sales(v), "issue": issue, "more": more, "severity": "red" if prio <= 0 else "amber",
                     "priority": prio, "kinds": sorted(_kinds(v))})
    rows.sort(key=lambda r: r["priority"])
    health = data_health(sea, air)

    # Clearance stages funnel
    stage_items = []
    for s in open_sea:
        if s.stage:
            stage_items.append({"id": s.id, "identifier": s.bl_no, "consignee": s.consignee_name_en or "",
                                "days": (today - s.eta).days if s.eta else None, "stage": s.stage,
                                "stage_name": STAGES[s.stage][0], "pending": s.stage_pending or ""})
    stages = [{"stage": k, "name": n, "meaning": m, "count": sum(1 for i in stage_items if i["stage"] == k)}
              for k, (n, m) in STAGES.items()]

    # Pre-alert breakdown (open jobs only) + docs pending (no Bayan yet)
    def st(v):
        return v.pre_alert_status or "Not updated"
    tally = {k: {"sea": 0, "air": 0} for k in PREALERT_ORDER}
    for s in open_sea:
        tally.setdefault(st(s), {"sea": 0, "air": 0})["sea"] += 1
    for a in open_air:
        tally.setdefault(st(a), {"sea": 0, "air": 0})["air"] += 1
    prealert = [{"status": k, "sea": t["sea"], "air": t["air"], "total": t["sea"] + t["air"],
                 "meaning": PREALERT_MEANING.get(k, "")} for k, t in tally.items()]
    docs_pending = []
    for v in allv:
        if (v.bayan_no or "").strip():
            continue
        docs_pending.append({"id": v.id, "identifier": _ident(v), "mode": _mode(v), "consignee": v.consignee_name_en or "",
                             "days": (v.eta - today).days if v.eta else None, "eta": v.eta, "status": st(v)})
    docs_pending.sort(key=lambda r: (r["eta"] is None, r["eta"] or dt.date.max))

    return {"today": today, "headline": headline, "kpis": kpis, "health": health,
            "actions": rows, "stages": stages, "stage_items": stage_items,
            "prealert": prealert, "docs_pending": docs_pending}


# ───────────────────────── Dashboard ─────────────────────────
def dashboard(sea: list[SeaShipmentOut], air: list[AirShipmentOut], today: dt.date) -> dict:
    open_sea = [s for s in sea if not s.is_closed]
    open_air = [a for a in air if not a.is_closed]

    def cnt(views, *statuses):
        return sum(1 for v in views if v.status in statuses)

    real_cntr = lambda c: c.container_no not in ("TBA", "LCL")      # noqa: E731
    total_containers = sum(1 for s in sea for c in s.containers if real_cntr(c))
    empties_pending = sum(1 for s in sea for c in s.containers
                          if c.pullout_from_port_date and c.empty_cntr_status != "Returned" and not c.empty_return_date)
    stage_n = lambda k: sum(1 for s in open_sea if s.stage == k)      # noqa: E731
    week = today + dt.timedelta(days=7)

    sea_kpis = {
        "total_bls": len(sea), "total_containers": total_containers, "active_bls": len(open_sea),
        "in_transit": cnt(sea, "In Transit"),
        "arriving_today": sum(1 for s in sea if s.eta == today),
        "arriving_7d": sum(1 for s in sea if s.eta and today <= s.eta <= week),
        "arrived_do_pending": cnt(sea, "Arrived - D/O Pending"),
        "under_clearance": cnt(sea, "D/O Collected", "Bayan Submitted", "Duty Paid"),
        "port_charges_paid": cnt(sea, "Port Charges Paid"),
        "closed_bls": cnt(sea, "Closed"),
        "ready_for_pullout": stage_n(4), "empties_pending": empties_pending, "all_paid_do_not_linked": stage_n(3),
        "pending_update": cnt(sea, "Pending Update"),
        "tba_containers": sum(1 for s in sea for c in s.containers if c.container_no == "TBA"),
        "action_needed": sum(1 for s in open_sea if s.alerts),
        "docs_awaited": sum(1 for s in sea if re.search(r"Awaiting Docs|Regulatory Docs|Docs Incomplete", s.pre_alert_status or "")),
        "customs_hold": sum(1 for s in sea if re.search(r"On Hold|Under Inspection", s.fasah_status or "")),
        "detention_running": sum(1 for s in sea if s.detention_extension == "Detention Running"),
        "bayan_overdue": sum(1 for s in sea if "bayan_overdue" in _kinds(s)),
        "demurrage_risk": sum(1 for s in sea if "demurrage" in _kinds(s)),
        "not_ready": sum(1 for s in sea if "not_ready" in _kinds(s)),
    }
    air_kpis = {
        "total_open": len(open_air),
        "in_transit": cnt(air, "In Transit"), "arrived_bayan_pending": cnt(air, "Arrived - Bayan Pending"),
        "storage_risk": sum(1 for a in air if "storage_risk" in _kinds(a)),
        "under_clearance": cnt(air, "Bayan Submitted", "Duty Paid", "Customs Released", "GHA Paid"),
        "ready_at_loading_point": cnt(air, "Ready at Loading Point"),
        "collected": cnt(air, "Collected"), "delivered": cnt(air, "Delivered"),
    }

    # by consignee (open sea jobs)
    cons: dict[str, dict] = {}
    for s in open_sea:
        r = cons.setdefault(s.consignee_name_en or "—", {"consignee": s.consignee_name_en or "—", "active_bls": 0, "under_clearance": 0, "pulled_out_partial": 0})
        r["active_bls"] += 1
        r["under_clearance"] += s.status in ("D/O Collected", "Bayan Submitted", "Duty Paid")
        r["pulled_out_partial"] += s.status in ("Pulled Out", "Partially Pulled Out")
    by_consignee = sorted(cons.values(), key=lambda r: (-r["active_bls"], r["consignee"]))

    lines: dict[str, dict] = {}
    for s in open_sea:
        if not s.shipping_line:
            continue
        r = lines.setdefault(s.shipping_line, {"shipping_line": s.shipping_line, "active_bls": 0, "containers": 0})
        r["active_bls"] += 1
        r["containers"] += sum(1 for c in s.containers if real_cntr(c))
    by_line = sorted(lines.values(), key=lambda r: r["shipping_line"].lower())

    # sales person contribution (counted once per BL / AWB, closed + archived included)
    sp: dict[str, dict] = defaultdict(lambda: {"sea": 0, "air": 0, "done": 0})
    for s in sea:
        sp[_sales(s)]["sea"] += 1; sp[_sales(s)]["done"] += s.is_closed
    for a in air:
        sp[_sales(a)]["air"] += 1; sp[_sales(a)]["done"] += a.is_closed
    grand = sum(r["sea"] + r["air"] for r in sp.values()) or 1
    sales = []
    for name, r in sp.items():
        t = r["sea"] + r["air"]
        sales.append({"sales_person": name, "total": t, "sea": r["sea"], "air": r["air"], "share": t / grand,
                      "share_bar": "▇" * max(1, round(t / grand * 15)) + f"  {t / grand:.0%}",
                      "in_progress": t - r["done"], "completed": r["done"], "pct_completed": (r["done"] / t) if t else 0})
    sales.sort(key=lambda r: -r["total"])
    return {"as_of": today, "sea": sea_kpis, "air": air_kpis, "by_consignee": by_consignee, "by_shipping_line": by_line,
            "sales": sales, "sales_note": f"Based on {len(sea) + len(air)} shipments (incl. archive) · counted once per BL / AWB (not per container) · sales person taken from the Consignee master"}
