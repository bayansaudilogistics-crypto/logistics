"""Automatic STATUS columns. Pure functions - no DB access - so they are trivial to unit test.

Sea priority (first match wins) mirrors the template's `STATUS (auto)` formula."""
from __future__ import annotations

import datetime as dt
from typing import Protocol, Sequence

SEA_CLOSED_FLAGS = {"all done", "delivered"}


class _Container(Protocol):
    pullout_from_port_date: dt.date | None
    empty_return_date: dt.date | None
    empty_cntr_status: str | None


def _t(v: str | None) -> str:
    return (v or "").strip()


def is_lcl(no_of_units: str | None) -> bool:
    return _t(no_of_units).upper() == "LCL"


def sea_status(sh, today: dt.date) -> str:
    cons: Sequence[_Container] = list(sh.containers) or []

    # 1. Closed
    returned = bool(cons) and all(c.empty_return_date or _t(c.empty_cntr_status) == "Returned" for c in cons)
    if _t(sh.closed_per_old_tracker).lower() in SEA_CLOSED_FLAGS or returned:
        return "Closed"
    # 2-3. Pulled out
    pulled = sum(1 for c in cons if c.pullout_from_port_date)
    if cons and pulled == len(cons):
        return "Pulled Out"
    if pulled > 0:
        return "Partially Pulled Out"
    # 4-7. Charges / customs / D-O
    if _t(sh.terminal_invoice) == "Paid":
        return "Port Charges Paid"
    if sh.duty_fees_paid_date:
        return "Duty Paid"
    if _t(sh.mawani) == "Paid" or _t(sh.bayan_no):
        return "Bayan Submitted"
    if sh.do_collected_date:
        return "D/O Collected"
    # 8-10. ETA based
    if not sh.eta:
        return "Pending Update"
    return "In Transit" if sh.eta > today else "Arrived - D/O Pending"


def fasah_display(sh) -> str | None:
    """Stored FASAH status is preserved; the grid shows 'D/O Not Linked' while D/O Collected is empty."""
    if not sh.do_collected_date:
        return "D/O Not Linked"
    return sh.fasah_status


def air_status(a, today: dt.date) -> str:
    if a.delivered_to_client_date:
        return "Delivered"
    if a.cargo_collected_date or _t(a.cargo_status) == "Released":
        return "Collected"
    if _t(a.cargo_status) == "Ready to Load":
        return "Ready at Loading Point"
    if _t(a.gha_payment) == "Invoice Paid":
        return "GHA Paid"
    if _t(a.fasah_status) == "Fully Released":
        return "Customs Released"
    if a.duty_fees_paid_date:
        return "Duty Paid"
    if _t(a.bayan_no):
        return "Bayan Submitted"
    if a.eta:
        return "Arrived - Bayan Pending" if a.eta <= today else "In Transit"
    return "Pending Update"


def sea_closed_reference_date(sh) -> dt.date | None:
    """Date the 7-day archive countdown starts from: last empty return date (fallback: last edit)."""
    dates = [c.empty_return_date for c in sh.containers if c.empty_return_date]
    if dates:
        return max(dates)
    return sh.updated_at.date() if sh.updated_at else None


# ───────────── clearance stages (Action Board funnel) ─────────────
STAGES = {
    1: ("1 · Bayan Issued", "FASAH not released / duty not paid"),
    2: ("2 · D/O / Port Pending", "Customs cleared – D/O or terminal invoice pending"),
    3: ("3 · D/O Not Linked", "All paid – D/O to be linked on FASAH"),
    4: ("4 · Ready for Pullout", "D/O linked – book truck / pull out"),
    5: ("5 · Empty Return Pending", "Pulled out – empty container(s) not yet returned"),
}


def sea_stage(sh, status: str) -> tuple[int | None, str | None]:
    """Returns (stage 1-5 or None, 'pending / next step' text). Same branching as the Action Board formula."""
    if status == "Closed":
        return None, None
    if status == "Pulled Out":
        n = sum(1 for c in sh.containers if c.pullout_from_port_date and _t(c.empty_cntr_status) != "Returned" and not c.empty_return_date)
        return (5, f"{n} empty container(s) to return") if n else (None, None)
    if not _t(sh.bayan_no):
        return None, None
    released = _t(sh.fasah_status) == "Fully Released" and bool(sh.duty_fees_paid_date)
    invoice = _t(sh.terminal_invoice) == "Paid"
    if not released and not invoice:
        pend = [x for x, ok in (("FASAH release", _t(sh.fasah_status) == "Fully Released"), ("duty", bool(sh.duty_fees_paid_date))) if not ok]
        return 1, " / ".join(pend) + " pending"
    if not sh.do_collected_date or not invoice:
        pend = (["collect D/O"] if not sh.do_collected_date else []) + (["terminal invoice"] if not invoice else [])
        return 2, " / ".join(pend)
    if _t(sh.shipping_line_status) != "D/O Linked":
        return 3, "Link D/O on FASAH"
    return 4, ("Pull out balance containers" if status == "Partially Pulled Out" else "Book truck / pull out")
