"""Seed the database with the template's Lists + sample shipments.

    python -m app.seed            # create tables if needed and seed (skips if data exists)
    python -m app.seed --reset    # drop everything first

The sample dates are anchored on 21-Dec-2026 (same as the template). Run with FROZEN_TODAY=2026-12-21
to see exactly the alerts shown in the template's Action Board."""
from __future__ import annotations

import argparse
import asyncio
import datetime as dt

from sqlalchemy import func, select

from app.database import SessionLocal, engine
from app.models import (AirShipment, AlertSetting, AwbPrefix, Base, Consignee, LookupList, SeaContainer, SeaShipment)
from app.seed_data import ALERT_SETTINGS, AWB_PREFIXES, CONSIGNEES, LISTS

D = dt.date


async def seed_master(s) -> dict[str, Consignee]:
    for name, values in LISTS.items():
        for i, v in enumerate(values):
            s.add(LookupList(list_name=name, value=v, sort_order=i))
    for p, (airline, code, gha) in AWB_PREFIXES.items():
        s.add(AwbPrefix(prefix=p, airline=airline, airline_code=code, gha=gha))
    for k, v, d in ALERT_SETTINGS:
        s.add(AlertSetting(key=k, value=v, description=d))
    cons = {c["name_en"]: Consignee(**c) for c in CONSIGNEES}
    s.add_all(cons.values())
    await s.flush()
    return cons


def sea(cons, name, order, containers, **kw) -> SeaShipment:
    sh = SeaShipment(consignee_id=cons[name].id, sort_index=order, **kw)
    sh.containers = [SeaContainer(position=i, **c) for i, c in enumerate(containers)]
    return sh


async def seed_samples(s, cons) -> None:
    s.add_all([
        # JOP-001: 2 containers, one pulled out -> "Partially Pulled Out", demurrage risk day 6
        sea(cons, "Sample Trading Co.", 1,
            [dict(container_no="MSCU1234565", pullout_from_port_date=D(2026, 12, 19), last_return_date=D(2026, 12, 29), delivery_location="Riyadh"),
             dict(container_no="MSCU7654320", last_return_date=D(2026, 12, 29), delivery_location="Riyadh")],
            jop="JOP-001", bl_no="SMPL0000001", bl_status="Seaway Bill", no_of_units="2*40HC", shipping_line="MSC", port="SAJED",
            pre_alert_status="Pre-alert Email Sent", eta=D(2026, 12, 15), manifested="Manifested", manifest_date=D(2026, 12, 14),
            bayan_no="1000001", trml="RSGT", bayan_issued_date=D(2026, 12, 16), shipping_line_status="D/O Linked",
            do_collected_date=D(2026, 12, 17), detention_extension="Within Free Time", mawani="Paid", fasah_status="Fully Released",
            terminal_invoice="Paid", duty_fees_paid_date=D(2026, 12, 17), commodity="General cargo", consignee_contact="Mr. Sample / 05X XXX XXXX"),
        # JOP-002: still in transit, nothing due
        sea(cons, "Demo Industries Ltd", 2, [dict(container_no="TCLU1112223")],
            jop="JOP-002", bl_no="DEMO0000002", bl_status="Original BL Received", no_of_units="1*20", shipping_line="Hapag-Lloyd", port="SAJED",
            pre_alert_status="Pre-alert Email Sent", eta=D(2026, 12, 25), manifested="Not Manifested"),
        # JOP-003: LCL, manifested, no Bayan -> Bayan overdue (9-day LCL rule), D/O not collected
        sea(cons, "Example Foods Est.", 3, [dict(container_no="LCL")],
            jop="JOP-003", bl_no="EXMP0000003", bl_status="Seaway Bill", no_of_units="LCL", shipping_line="CMA CGM", port="SAJED",
            pre_alert_status="Docs Complete", eta=D(2026, 12, 10), manifested="Manifested", manifest_date=D(2026, 12, 11), commodity="Foodstuff"),
        # JOP-004: ETA today, not manifested, docs incomplete
        sea(cons, "Sample Trading Co.", 4, [dict(container_no="MSKU9876543")],
            jop="JOP-004", bl_no="SMPL0000004", bl_status="Seaway Bill", no_of_units="1*40", shipping_line="Maersk", port="KAP",
            pre_alert_status="Docs Incomplete - Follow Up", eta=D(2026, 12, 21), manifested="Not Manifested"),
        # Archived (the template's "Sea – Closed" tab)
        sea(cons, "Demo Industries Ltd", 5,
            [dict(container_no="TGHU5556667", pullout_from_port_date=D(2026, 11, 17), last_return_date=D(2026, 11, 24),
                  empty_cntr_status="Returned", empty_return_date=D(2026, 11, 22), delivery_location="Riyadh")],
            jop="JOP-000", bl_no="DEMO0000005", bl_status="Seaway Bill", no_of_units="1*40", shipping_line="MSC", port="KAP",
            pre_alert_status="Pre-alert Email Sent", eta=D(2026, 11, 14), manifested="Manifested", manifest_date=D(2026, 11, 13),
            bayan_no="70001", trml="NCT", bayan_issued_date=D(2026, 11, 15), shipping_line_status="D/O Linked", do_collected_date=D(2026, 11, 16),
            detention_extension="Within Free Time", mawani="Paid", fasah_status="Fully Released", terminal_invoice="Paid",
            duty_fees_paid_date=D(2026, 11, 16), archived=True, archived_at=dt.datetime(2026, 12, 1, 6, 0)),
        # Air
        AirShipment(consignee_id=cons["Demo Industries Ltd"].id, sort_index=1, jop="JOP-A01", mawb_hawb_no="157-12345675", pieces=5,
                    gross_wt_kg=120.0, airport="JED", pre_alert_status="Pre-alert Email Sent", gha="SAL", eta=D(2026, 12, 20)),
        AirShipment(consignee_id=cons["Sample Trading Co."].id, sort_index=2, jop="JOP-A02", mawb_hawb_no="065-11111111", pieces=3,
                    gross_wt_kg=85.5, airport="JED", pre_alert_status="Pre-alert Email Sent", gha="SAL", eta=D(2026, 12, 16),
                    bayan_no="800001", bayan_issued_date=D(2026, 12, 17), do_status="DO Ready", duty_fees_paid_date=D(2026, 12, 17),
                    fasah_status="Fully Released", gha_payment="Invoice Paid", cargo_status="Released",
                    cargo_collected_date=D(2026, 12, 18), delivery_location="Riyadh"),
    ])


async def main(reset: bool) -> None:
    async with engine.begin() as conn:
        if reset:
            await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    async with SessionLocal() as s:
        if (await s.execute(select(func.count()).select_from(Consignee))).scalar():
            print("Database already seeded (use --reset to start over)."); return
        cons = await seed_master(s)
        await seed_samples(s, cons)
        await s.commit()
    print("Seeded: lists, 3 consignees, 4 open sea BLs (+1 archived), 2 air AWBs.")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--reset", action="store_true")
    asyncio.run(main(ap.parse_args().reset))
