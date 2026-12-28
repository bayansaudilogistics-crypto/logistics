"""Waybill / Proof-of-Delivery PDFs (ReportLab). Driver, truck, times, remarks and receiver signature are left blank for hand-filling."""
from __future__ import annotations

import datetime as dt
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas

from app.config import settings
from app.services import dates

NAVY = colors.HexColor("#14325c")


def _pod_dir() -> Path:
    p = Path(settings.pod_dir)
    p.mkdir(parents=True, exist_ok=True)
    return p


def _arabic(text: str | None) -> str | None:
    """Optional Arabic shaping - needs arabic-reshaper + python-bidi + ARABIC_FONT_PATH."""
    if not text or not settings.arabic_font_path:
        return None
    try:
        import arabic_reshaper
        from bidi.algorithm import get_display
        return get_display(arabic_reshaper.reshape(text))
    except Exception:
        return None


def _field(c: canvas.Canvas, x, y, label, value, w=88 * mm):
    c.setFont("Helvetica", 7.5); c.setFillColor(colors.grey); c.drawString(x, y + 9, label.upper())
    c.setFillColor(colors.black); c.setFont("Helvetica-Bold", 10)
    c.drawString(x, y - 2, str(value) if value not in (None, "") else "—")
    c.setStrokeColor(colors.lightgrey); c.line(x, y - 6, x + w, y - 6)


def _blank(c, x, y, label, w=88 * mm):
    c.setFont("Helvetica", 7.5); c.setFillColor(colors.grey); c.drawString(x, y + 9, label.upper())
    c.setStrokeColor(colors.black); c.setDash(1, 2); c.line(x, y - 6, x + w, y - 6); c.setDash()


def _render(path: Path, title: str, rows: list[tuple[str, object]], consignee, arabic_name, maps_url, ref: str) -> None:
    c = canvas.Canvas(str(path), pagesize=A4)
    W, H = A4
    c.setFillColor(NAVY); c.rect(0, H - 28 * mm, W, 28 * mm, fill=1, stroke=0)
    c.setFillColor(colors.white); c.setFont("Helvetica-Bold", 20); c.drawString(15 * mm, H - 15 * mm, "PIVOT SHIPPING")
    c.setFont("Helvetica", 11); c.drawString(15 * mm, H - 22 * mm, title)
    c.setFont("Helvetica", 9); c.drawRightString(W - 15 * mm, H - 15 * mm, f"Printed {dates.today():%d-%b-%Y}")
    c.drawRightString(W - 15 * mm, H - 22 * mm, ref)

    y = H - 45 * mm
    _field(c, 15 * mm, y, "Consignee", consignee, w=W - 30 * mm)
    ar = _arabic(arabic_name)
    if ar:
        from reportlab.pdfbase import pdfmetrics
        from reportlab.pdfbase.ttfonts import TTFont
        pdfmetrics.registerFont(TTFont("ArabicFont", settings.arabic_font_path))
        c.setFont("ArabicFont", 11); c.drawRightString(W - 15 * mm, y - 2, ar)
    y -= 16 * mm
    for i in range(0, len(rows), 2):
        for j, (lab, val) in enumerate(rows[i:i + 2]):
            _field(c, 15 * mm + j * 95 * mm, y, lab, val)
        y -= 14 * mm
    if maps_url:
        c.setFont("Helvetica", 7.5); c.setFillColor(colors.grey); c.drawString(15 * mm, y + 9, "DELIVERY MAP")
        c.setFillColor(colors.blue); c.setFont("Helvetica", 8); c.drawString(15 * mm, y - 2, maps_url)
        y -= 14 * mm
    c.setFillColor(NAVY); c.setFont("Helvetica-Bold", 10); c.drawString(15 * mm, y, "TO BE COMPLETED BY HAND"); y -= 12 * mm
    for i, labs in enumerate((("Driver name", "Truck plate no."), ("Loading time", "Delivery time"), ("Remarks", "Receiver name"))):
        for j, lab in enumerate(labs):
            _blank(c, 15 * mm + j * 95 * mm, y, lab)
        y -= 14 * mm
    y -= 8 * mm
    c.setStrokeColor(colors.black); c.rect(15 * mm, y - 28 * mm, 85 * mm, 30 * mm)
    c.rect(110 * mm, y - 28 * mm, 85 * mm, 30 * mm)
    c.setFillColor(colors.grey); c.setFont("Helvetica", 8)
    c.drawString(17 * mm, y - 4 * mm, "Driver signature"); c.drawString(112 * mm, y - 4 * mm, "Receiver signature & stamp")
    c.showPage(); c.save()


def make_sea_pod(sh, container) -> str:
    c = sh.consignee
    name = f"POD_{sh.bl_no}_{container.container_no}.pdf".replace("/", "-")
    _render(_pod_dir() / name, "Waybill / Proof of Delivery – Sea Import",
            [("JOP", sh.jop), ("BL No", sh.bl_no), ("Container no.", container.container_no), ("Seal no.", container.seal_no),
             ("Gross weight (kg)", container.gross_wt_kg), ("Units", sh.no_of_units), ("Shipping line", sh.shipping_line),
             ("Port / terminal", " / ".join(x for x in (sh.port, sh.trml) if x)), ("Commodity", sh.commodity),
             ("Consignee contact", sh.consignee_contact), ("Delivery location", container.delivery_location),
             ("Pullout from port", container.pullout_from_port_date), ("Last return date (empty)", container.last_return_date),
             ("IMP No.", c.importer_no if c else None)],
            c.name_en if c else None, c.name_ar if c else None, c.maps_url if c else None, f"BL {sh.bl_no}")
    return f"/api/pods/{name}"


def make_air_pod(a) -> str:
    c = a.consignee
    name = f"POD_{a.mawb_hawb_no}.pdf"
    _render(_pod_dir() / name, "Waybill / Proof of Delivery – Air Import",
            [("JOP", a.jop), ("AWB no.", a.mawb_hawb_no), ("Pieces", a.pieces), ("Gross weight (kg)", a.gross_wt_kg),
             ("Airport", a.airport), ("GHA", a.gha), ("Cargo collected", a.cargo_collected_date),
             ("Delivery location", a.delivery_location), ("IMP No.", c.importer_no if c else None), ("Remarks", a.remarks)],
            c.name_en if c else None, c.name_ar if c else None, c.maps_url if c else None, f"AWB {a.mawb_hawb_no}")
    return f"/api/pods/{name}"
