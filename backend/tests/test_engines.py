"""Pure-function tests: statuses and alerts, expressed with plain objects (no DB)."""
import datetime as dt
from types import SimpleNamespace as NS

from app.services.alert_engine import air_alerts, sea_alerts
from app.services.status_engine import air_status, sea_stage, sea_status

TODAY = dt.date(2026, 12, 21)
D = dt.date


def cntr(**kw):
    base = dict(container_no="MSCU1234565", pullout_from_port_date=None, last_return_date=None, empty_cntr_status=None, empty_return_date=None)
    return NS(**{**base, **kw})


def bl(containers=None, **kw):
    base = dict(closed_per_old_tracker=None, terminal_invoice=None, duty_fees_paid_date=None, mawani=None, bayan_no=None,
                do_collected_date=None, eta=None, containers=containers or [cntr()], no_of_units="1*40", manifested=None,
                manifest_date=None, docs_with_broker=None, bayan_issued_date=None, fasah_status=None, pre_alert_status=None,
                shipping_line_status=None, detention_extension=None, updated_at=None)
    return NS(**{**base, **kw})


def kinds(sh):
    return [a.kind for a in sea_alerts(sh, sea_status(sh, TODAY), TODAY, {})]


# ───────── STATUS (auto) priority ─────────
def test_status_priority_chain():
    assert sea_status(bl(), TODAY) == "Pending Update"
    assert sea_status(bl(eta=D(2026, 12, 25)), TODAY) == "In Transit"
    assert sea_status(bl(eta=D(2026, 12, 21)), TODAY) == "Arrived - D/O Pending"
    assert sea_status(bl(eta=D(2026, 12, 1), do_collected_date=D(2026, 12, 2)), TODAY) == "D/O Collected"
    assert sea_status(bl(bayan_no="1"), TODAY) == "Bayan Submitted"
    assert sea_status(bl(mawani="Paid"), TODAY) == "Bayan Submitted"
    assert sea_status(bl(bayan_no="1", duty_fees_paid_date=D(2026, 12, 2)), TODAY) == "Duty Paid"
    assert sea_status(bl(bayan_no="1", duty_fees_paid_date=D(2026, 12, 2), terminal_invoice="Paid"), TODAY) == "Port Charges Paid"


def test_pullout_and_closed():
    a, b = cntr(pullout_from_port_date=D(2026, 12, 19)), cntr()
    assert sea_status(bl([a, b]), TODAY) == "Partially Pulled Out"
    assert sea_status(bl([a, cntr(pullout_from_port_date=D(2026, 12, 20))]), TODAY) == "Pulled Out"
    done = [cntr(pullout_from_port_date=D(2026, 12, 19), empty_return_date=D(2026, 12, 20)),
            cntr(pullout_from_port_date=D(2026, 12, 19), empty_cntr_status="Returned")]
    assert sea_status(bl(done), TODAY) == "Closed"
    assert sea_status(bl(closed_per_old_tracker="All Done"), TODAY) == "Closed"


def test_air_status_chain():
    a = NS(delivered_to_client_date=None, cargo_collected_date=None, cargo_status=None, gha_payment=None, fasah_status=None,
           duty_fees_paid_date=None, bayan_no=None, eta=D(2026, 12, 20))
    assert air_status(a, TODAY) == "Arrived - Bayan Pending"
    a.bayan_no = "8"; assert air_status(a, TODAY) == "Bayan Submitted"
    a.cargo_collected_date = D(2026, 12, 21); assert air_status(a, TODAY) == "Collected"
    a.delivered_to_client_date = D(2026, 12, 21); assert air_status(a, TODAY) == "Delivered"


# ───────── alerts ─────────
def test_bayan_overdue_fcl_vs_lcl_threshold():
    assert "bayan_overdue" in kinds(bl(eta=TODAY))                                   # 0 days -> red on ETA day
    assert "bayan_overdue" not in kinds(bl(eta=D(2026, 12, 13), no_of_units="LCL"))  # 8 days < 9
    assert "bayan_overdue" in kinds(bl(eta=D(2026, 12, 12), no_of_units="LCL"))      # 9 days


def test_demurrage_text_fcl_and_lcl():
    sh = bl(eta=D(2026, 12, 15))
    assert [a.text for a in sea_alerts(sh, sea_status(sh, TODAY), TODAY, {}) if a.kind == "demurrage"] == ["Demurrage risk - day 6 since ETA, not pulled out"]
    lcl = bl(eta=D(2026, 12, 1), no_of_units="LCL", bayan_no="1", bayan_issued_date=D(2026, 12, 20))
    t = [a.text for a in sea_alerts(lcl, sea_status(lcl, TODAY), TODAY, {}) if a.kind == "demurrage"][0]
    assert t == "Demurrage risk - LCL day 3 (started 19-Dec, day before Bayan), not pulled out"


def test_no_demurrage_once_pulled_out():
    sh = bl([cntr(pullout_from_port_date=D(2026, 12, 19))], eta=D(2026, 12, 15), bayan_no="1")
    assert "demurrage" not in kinds(sh)


def test_manifest_broker_variants():
    new = bl(eta=D(2026, 12, 25), manifested="Manifested", manifest_date=TODAY, docs_with_broker="Yes")
    assert sea_alerts(new, "In Transit", TODAY, {})[0].text == "NEW - Manifested, docs with broker - notify broker"
    assert sea_alerts(new, "In Transit", TODAY, {})[0].priority == -1
    old = bl(manifested="Manifested", manifest_date=D(2026, 12, 18), docs_with_broker="Yes")
    assert sea_alerts(old, "Pending Update", TODAY, {})[0].text == "Docs with broker - Bayan pending, manifested 3 day(s) ago"
    assert sea_alerts(bl(manifested="Manifested"), "Pending Update", TODAY, {})[0].text == "Manifested - ready for Bayan"


def test_not_ready_for_pullout_lists_what_is_pending():
    sh = bl(eta=D(2026, 12, 10), bayan_no="1", bayan_issued_date=D(2026, 12, 15), fasah_status="Under Clearance", terminal_invoice="Paid",
            do_collected_date=D(2026, 12, 16))
    t = [a.text for a in sea_alerts(sh, sea_status(sh, TODAY), TODAY, {}) if a.kind == "not_ready"][0]
    assert t == "Not ready for pullout - 6 days after Bayan (pending: FASAH, Duty)"


def test_holds_detention_empty_return():
    sh = bl([cntr(pullout_from_port_date=D(2026, 12, 1), last_return_date=D(2026, 12, 10)), cntr(pullout_from_port_date=D(2026, 12, 1), last_return_date=D(2026, 12, 10))],
            eta=D(2026, 12, 1), bayan_no="1", shipping_line_status="On Hold - Line", fasah_status="Under Inspection", detention_extension="Detention Running",
            do_collected_date=D(2026, 12, 2))
    k = kinds(sh)
    assert {"line_hold", "customs_hold", "detention", "empty_return"} <= set(k)
    assert [a.text for a in sea_alerts(sh, "Pulled Out", TODAY, {}) if a.kind == "empty_return"] == ["Empty return overdue - 2 cntr(s) past last return date"]


def test_closed_jobs_raise_no_alerts():
    assert kinds(bl(closed_per_old_tracker="All Done", eta=D(2026, 1, 1))) == []


def test_air_storage_risk_is_strictly_more_than_3_days():
    a = NS(eta=D(2026, 12, 18), pre_alert_status=None, bayan_no="1", fasah_status=None, cargo_status=None)
    assert "storage_risk" not in [x.kind for x in air_alerts(a, "Bayan Submitted", TODAY, {})]     # 3 days
    a.eta = D(2026, 12, 17)
    assert "storage_risk" in [x.kind for x in air_alerts(a, "Bayan Submitted", TODAY, {})]         # 4 days


# ───────── clearance stages ─────────
def test_stage_funnel():
    base = dict(eta=D(2026, 12, 1), bayan_no="1")
    assert sea_stage(bl(**base), "Bayan Submitted")[0] == 1
    assert sea_stage(bl(**base, fasah_status="Fully Released", duty_fees_paid_date=D(2026, 12, 5)), "Duty Paid")[0] == 2
    paid = dict(**base, fasah_status="Fully Released", duty_fees_paid_date=D(2026, 12, 5), terminal_invoice="Paid", do_collected_date=D(2026, 12, 6))
    assert sea_stage(bl(**paid), "Port Charges Paid")[0] == 3
    assert sea_stage(bl(**paid, shipping_line_status="D/O Linked"), "Port Charges Paid")[0] == 4
    assert sea_stage(bl([cntr(pullout_from_port_date=D(2026, 12, 7))], **paid), "Pulled Out")[0] == 5
