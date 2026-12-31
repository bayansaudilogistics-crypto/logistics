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

D = dt.date

LISTS = {
    "shipping_line": [
        "CMA CGM", "CORDELIA", "COSCO", "CUL", "EFS", "ESL", "Evergreen", "FREIGHT CARE", "GAC",
        "GEVO", "Hapag-Lloyd", "KMTC", "Maersk", "MSC", "OOCL", "PIL", "PRIDE", "SHARAF",
        "TS Lines", "Wan Hai", "Messina", "FLOCK", "NVOCC",
    ],
    "bl_status": [
        "Original BL Received", "Telex Release", "Seaway Bill", "Awaiting Original BL", "Surrendered", "HBL",
    ],
    "pre_alert_status": [
        "Pre-alert Email Sent", "Awaiting Docs from Cnee", "Regulatory Docs Awaited",
        "Docs Incomplete - Follow Up", "Docs Complete",
    ],
    "shipping_line_status": [
        "Arrival Notice Received", "Invoice Received", "Charges Paid", "D/O Requested", "On Hold - Line",
        "D/O Linked", "Cancelled Shipment",
    ],
    "detention_extension": [
        "Within Free Time", "Extension Requested", "Extension Approved", "Detention Running",
        "Detention Paid", "Not Applicable",
    ],
    "port": ["SAJED", "SADMM", "KAP", "DRY PORT", "YCP", "KFIP YANBU"],
    "fasah_status": [
        "Under Clearance", "Under Inspection", "On Hold", "Ready to Pay Duty", "Delivery Pending",
        "Fully Released", "D/O Not Linked", "Cancelled shipment",
    ],
    "empty_cntr_status": ["Pending", "Extension Req", "Returned"],
    "trml": ["RSGT", "DPW", "NCT", "UTC"],
    "airline": [
        "Saudia Cargo", "Emirates SkyCargo", "Qatar Airways Cargo", "Etihad Cargo", "Turkish Cargo",
        "Lufthansa Cargo", "Cathay Cargo", "EgyptAir Cargo", "flydubai Cargo",
        "Singapore Airlines Cargo", "Korean Air Cargo", "China Southern Cargo",
    ],
    "airport": ["JED", "RUH", "DMM", "MED"],
    "mawani": ["Inv Requested", "Sent", "Not Paid", "Paid", "N/A"],
    "fasah_status_air": [
        "Under Clearance", "Under Inspection", "On Hold", "Ready to Pay Duty", "Delivery Pending",
        "Fully Released",
    ],
    "gha": ["SAL", "SATS", "Swissport", "dnata", "Other"],
    "gha_payment": ["Invoice Not Ready", "Invoice Issued", "Invoice Paid"],
    "cargo_status": ["No Location", "Location Assigned", "Ready to Load", "Released"],
    "do_status": ["Not Ready", "Payment Pending", "Paid", "DO Ready"],
    "closed_per_old_tracker": ["All Done", "Delivered"],
    "delivery_location": ["Jeddah", "Riyadh", "Al Kharj", "Dammam", "Madinah"],
}

CONSIGNEES = [
    {
        "name_en": "Sample Trading Co.",
        "name_ar": "شركة نموذج للتجارة",
        "sales_person": "Sales Person 1",
        "importer_no": "1000001",
        "maps_url": "https://maps.google.com/?q=24.713600,46.675300",
    },
    {
        "name_en": "Demo Industries Ltd",
        "name_ar": "شركة ديمو للصناعات المحدودة",
        "sales_person": "Sales Person 2",
        "importer_no": "1000002",
        "maps_url": None,
    },
    {
        "name_en": "Example Foods Est.",
        "name_ar": "مؤسسة مثال للأغذية",
        "sales_person": "Sales Person 1",
        "importer_no": "1000003",
        "maps_url": None,
    },
]

AWB_PREFIXES = {
    "055": ("ITA Airways", "AZ", "SAL"),
    "065": ("Saudia", "SV", "SAL"),
    "070": ("Syrian Air", "RB", "SAL"),
    "071": ("Ethiopian Airlines", "ET", "SAL"),
    "072": ("Gulf Air", "GF", "SAL"),
    "075": ("British Airways", "BA", "SATS"),
    "076": ("Middle East Airlines", "ME", "SAL"),
    "077": ("EgyptAir", "MS", "SAL"),
    "078": ("Cyprus Airways", "CY", "SATS"),
    "096": ("Iran Air", "IR", "SAL"),
    "098": ("Air India", "AI", "SATS"),
    "104": ("Eurowings", "EW", "SAL"),
    "124": ("Air Algérie", "AH", "SAL"),
    "125": ("British Airways", "BA", "SATS"),
    "126": ("Garuda Indonesia", "GA", "SAL"),
    "141": ("flydubai", "FZ", "SAL"),
    "147": ("Royal Air Maroc", "AT", "SAL"),
    "151": ("Jordan Aviation", "R5", "SAL"),
    "157": ("Qatar Airways", "QR", "SAL"),
    "176": ("Emirates", "EK", "SAL"),
    "199": ("Tunisair", "TU", "SAL"),
    "200": ("Sudan Airways", "SD", "SATS"),
    "214": ("Pakistan International Airlines", "PK", "SATS"),
    "217": ("Thai Airways International", "TG", "SATS"),
    "228": ("Vistara", "UK", "SATS"),
    "229": ("Kuwait Airways", "KU", "SAL"),
    "232": ("Malaysia Airlines", "MH", "SAL"),
    "235": ("Turkish Airlines", "TK", "SAL"),
    "250": ("Uzbekistan Airways", "HY", "SAL"),
    "255": ("Ariana Afghan Airlines", "FG", "SAL"),
    "310": ("Batik Air Malaysia (Malindo)", "OD", "SATS"),
    "312": ("IndiGo", "6E", "SATS"),
    "325": ("Nile Air", "NP", "SATS"),
    "381": ("Air Cairo", "SM", "SAL"),
    "384": ("Kam Air", "RQ", "SAL"),
    "390": ("Aegean Airlines", "A3", "SAL"),
    "413": ("Somon Air", "SZ", "SAL"),
    "465": ("Air Astana", "KC", "SAL"),
    "477": ("Nesma Airlines", "NE", "SAL"),
    "486": ("Jazeera Airways", "J9", "SATS"),
    "488": ("Centrum Air", "C6", "SATS"),
    "490": ("Air Senegal", "HC", "SATS"),
    "512": ("Royal Jordanian", "RJ", "SAL"),
    "514": ("Air Arabia", "G9", "SAL"),
    "516": ("Akasa Air", "QP", "SATS"),
    "546": ("Afriqiyah Airways", "8U", "SAL"),
    "560": ("flyadeal", "F3", "SAL"),
    "607": ("Etihad Airways", "EY", "SAL"),
    "618": ("Scoot", "TR", "SATS"),
    "624": ("Pegasus Airlines", "PC", "SATS"),
    "635": ("Yemenia", "IY", "SAL"),
    "672": ("Royal Brunei Airlines", "BI", "SAL"),
    "673": ("AirSial", "PF", "SAL"),
    "703": ("Flynas", "XY", "SATS"),
    "710": ("Air Peace", "P4", "SATS"),
    "771": ("Azerbaijan Airlines", "J2", "SAL"),
    "775": ("SpiceJet", "SG", "SAL"),
    "779": ("US-Bangla Airlines", "BS", "SATS"),
    "796": ("Nouvelair", "BJ", "SAL"),
    "807": ("AirAsia", "D7", "SATS"),
    "816": ("Batik Air Malaysia (Malindo)", "OD", "SATS"),
    "843": ("AirAsia", "D7", "SATS"),
    "880": ("Hainan Airlines", "HU", "SATS"),
    "897": ("Air Samarkand", "9S", "SAL"),
    "910": ("Oman Air", "WY", "SAL"),
    "960": ("SalamAir", "OV", "SAL"),
    "990": ("Lion Air", "JT", "SAL"),
    "997": ("Biman Bangladesh", "BG", "SAL"),
}

ALERT_SETTINGS = [
    ("bayan_overdue_days", 0, "Bayan overdue: days after ETA with no Bayan (0 = red on ETA day)"),
    ("demurrage_risk_days", 3, "Demurrage risk: days after ETA, not pulled out"),
    ("not_ready_pullout_days", 4, "Not ready for pullout: days after Bayan issued"),
    (
        "lcl_bayan_overdue_days",
        9,
        "LCL - Bayan overdue: days after ETA (LCL Bayan is prepared 7-9 days after ETA)",
    ),
]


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
