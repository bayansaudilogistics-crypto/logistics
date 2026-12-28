from __future__ import annotations

import datetime as dt
import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, field_validator

CONTAINER_RE = re.compile(r"^([A-Z]{4}[0-9]{7}|TBA|LCL)$")
AWB_RE = re.compile(r"^[0-9]{3}-[0-9]{8}$")

Severity = Literal["red", "amber", "closed", "ok"]


def norm_container(v: str) -> str:
    v = re.sub(r"\s+", "", v or "").upper()
    if not CONTAINER_RE.match(v):
        raise ValueError(f"Invalid container number '{v}' - expected 4 letters + 7 digits (or TBA / LCL)")
    return v


def _blank_to_none(v):
    return None if isinstance(v, str) and not v.strip() else v


class Model(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ───────────── master data ─────────────
class ConsigneeIn(Model):
    name_en: str
    name_ar: str | None = None
    importer_no: str | None = None
    sales_person: str | None = None
    maps_url: str | None = None

    @field_validator("name_en")
    @classmethod
    def _name_en(cls, v):
        v = (v or "").strip()
        if not v:
            raise ValueError("Consignee name is required")
        return v


class ConsigneeOut(ConsigneeIn):
    id: int


class AlertSettingOut(Model):
    key: str
    value: int
    description: str | None = None


# ───────────── sea ─────────────
class SeaContainerIn(Model):
    container_no: str | None = None
    pullout_from_port_date: dt.date | None = None
    last_return_date: dt.date | None = None
    empty_cntr_status: str | None = None
    empty_return_date: dt.date | None = None
    delivery_location: str | None = None
    seal_no: str | None = None
    gross_wt_kg: float | None = None

    @field_validator("container_no")
    @classmethod
    def _cn(cls, v):
        return norm_container(v) if v is not None else v

    _blank = field_validator("*", mode="before")(lambda cls, v: _blank_to_none(v))


class SeaContainerOut(SeaContainerIn):
    id: int
    position: int = 0
    pod_url: str | None = None
    container_no: str = "TBA"


class SeaShipmentFields(Model):
    jop: str | None = None
    consignee_id: int | None = None
    bl_status: str | None = None
    no_of_units: str | None = None
    shipping_line: str | None = None
    port: str | None = None
    pre_alert_status: str | None = None
    eta: dt.date | None = None
    manifested: Literal["Manifested", "Not Manifested"] | None = None
    manifest_date: dt.date | None = None
    docs_with_broker: Literal["Yes", "No"] | None = None
    commodity: str | None = None
    consignee_contact: str | None = None
    closed_per_old_tracker: str | None = None
    bayan_no: str | None = None
    trml: str | None = None
    bayan_issued_date: dt.date | None = None
    shipping_line_status: str | None = None
    do_collected_date: dt.date | None = None
    detention_extension: str | None = None
    mawani: str | None = None
    fasah_status: str | None = None
    terminal_invoice: str | None = None
    duty_fees_paid_date: dt.date | None = None

    _blank = field_validator("*", mode="before")(lambda cls, v: _blank_to_none(v))


class SeaShipmentUpdate(SeaShipmentFields):
    bl_no: str | None = None


class SeaShipmentCreate(SeaShipmentFields):
    bl_no: str
    container_no: str = "TBA"

    @field_validator("container_no")
    @classmethod
    def _cn(cls, v):
        return norm_container(v)

    @field_validator("bl_no")
    @classmethod
    def _bl(cls, v):
        v = (v or "").strip().upper()
        if not v:
            raise ValueError("BL No is required")
        return v


class AlertOut(Model):
    kind: str
    text: str
    severity: Literal["red", "amber"]
    priority: int            # -1 = NEW (top), 0 = red, 1 = amber


class SeaShipmentOut(SeaShipmentFields):
    id: int
    sort_index: int = 0
    bl_no: str
    archived: bool = False
    # derived
    consignee_name_en: str | None = None
    consignee_name_ar: str | None = None
    imp_no: str | None = None
    sales_person: str | None = None
    fasah_status_display: str | None = None
    status: str = ""
    is_closed: bool = False
    row_severity: Severity = "ok"
    alerts: list[AlertOut] = []
    alert_text: str = ""
    stage: int | None = None
    stage_pending: str | None = None
    containers: list[SeaContainerOut] = []
    first_container_label: str = ""          # "MSCU1234565 (+1)"
    is_lcl: bool = False


class BulkContainersIn(Model):
    text: str


class BulkContainersResult(Model):
    shipment: SeaShipmentOut
    filled_tba: list[str] = []
    added: list[str] = []
    rejected: list[dict] = []


# ───────────── air ─────────────
class AirShipmentFields(Model):
    jop: str | None = None
    consignee_id: int | None = None
    pieces: int | None = None
    gross_wt_kg: float | None = None
    airport: str | None = None
    pre_alert_status: str | None = None
    eta: dt.date | None = None
    bayan_no: str | None = None
    bayan_issued_date: dt.date | None = None
    do_status: str | None = None
    duty_fees_paid_date: dt.date | None = None
    fasah_status: str | None = None
    gha_payment: str | None = None
    cargo_status: str | None = None
    cargo_collected_date: dt.date | None = None
    delivered_to_client_date: dt.date | None = None
    remarks: str | None = None
    delivery_location: str | None = None

    _blank = field_validator("*", mode="before")(lambda cls, v: _blank_to_none(v))


class AirShipmentUpdate(AirShipmentFields):
    mawb_hawb_no: str | None = None

    @field_validator("mawb_hawb_no")
    @classmethod
    def _awb(cls, v):
        if v is None:
            return v
        v = v.strip()
        if not AWB_RE.match(v):
            raise ValueError("Invalid AWB - expected 999-12345678")
        return v


class AirShipmentCreate(AirShipmentFields):
    mawb_hawb_no: str

    @field_validator("mawb_hawb_no")
    @classmethod
    def _awb(cls, v):
        v = (v or "").strip()
        if not AWB_RE.match(v):
            raise ValueError("Invalid AWB - expected 999-12345678")
        return v


class AirShipmentOut(AirShipmentFields):
    id: int
    sort_index: int = 0
    mawb_hawb_no: str
    archived: bool = False
    pod_url: str | None = None
    gha: str | None = None
    consignee_name_en: str | None = None
    consignee_name_ar: str | None = None
    imp_no: str | None = None
    sales_person: str | None = None
    status: str = ""
    is_closed: bool = False
    row_severity: Severity = "ok"
    alerts: list[AlertOut] = []
    alert_text: str = ""
