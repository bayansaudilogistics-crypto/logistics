"""SQLAlchemy 2.0 models.

Sea: one `sea_shipments` row per BL + many `sea_containers` rows.
Air: one `air_shipments` row per AWB.
Archive ("Sea - Closed" / "Air - Closed" tabs) is an `archived` flag + `archived_at` timestamp.
"""
from __future__ import annotations

import datetime as dt

from sqlalchemy import Boolean, Date, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint, false
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


def _utcnow() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)


class Base(DeclarativeBase):
    pass


class Stamped:
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=_utcnow)
    updated_at: Mapped[dt.datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)


# ───────────────────────────── master data ─────────────────────────────
class Consignee(Base):
    __tablename__ = "consignees"
    id: Mapped[int] = mapped_column(primary_key=True)
    name_en: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    name_ar: Mapped[str | None] = mapped_column(String(255))
    importer_no: Mapped[str | None] = mapped_column(String(32))      # "IMP No."
    sales_person: Mapped[str | None] = mapped_column(String(128), index=True)
    maps_url: Mapped[str | None] = mapped_column(String(512))        # "Delivery Maps" tab


class LookupList(Base):
    """Dropdown options (Shipping Line, BL Status, Pre-alert Status, Port, TRML, ...)."""
    __tablename__ = "lookup_lists"
    __table_args__ = (UniqueConstraint("list_name", "value"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    list_name: Mapped[str] = mapped_column(String(64), index=True)
    value: Mapped[str] = mapped_column(String(255))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)


class AwbPrefix(Base):
    """AWB 3-digit prefix -> airline / GHA (drives the Air `GHA (auto)` column)."""
    __tablename__ = "awb_prefixes"
    prefix: Mapped[str] = mapped_column(String(3), primary_key=True)
    airline: Mapped[str | None] = mapped_column(String(128))
    airline_code: Mapped[str | None] = mapped_column(String(8))
    gha: Mapped[str | None] = mapped_column(String(64))


class AlertSetting(Base):
    __tablename__ = "alert_settings"
    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    value: Mapped[int] = mapped_column(Integer)
    description: Mapped[str | None] = mapped_column(String(255))


# ───────────────────────────── sea ─────────────────────────────
class SeaShipment(Stamped, Base):
    __tablename__ = "sea_shipments"
    id: Mapped[int] = mapped_column(primary_key=True)
    sort_index: Mapped[int] = mapped_column(Integer, default=0, index=True)

    # shipment info
    jop: Mapped[str | None] = mapped_column(String(32), index=True)
    consignee_id: Mapped[int | None] = mapped_column(ForeignKey("consignees.id"))
    bl_no: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    bl_status: Mapped[str | None] = mapped_column(String(64))
    no_of_units: Mapped[str | None] = mapped_column(String(32))          # "2*40HC", "LCL"
    shipping_line: Mapped[str | None] = mapped_column(String(64))
    port: Mapped[str | None] = mapped_column(String(32))
    pre_alert_status: Mapped[str | None] = mapped_column(String(64))
    eta: Mapped[dt.date | None] = mapped_column(Date, index=True)
    manifested: Mapped[str | None] = mapped_column(String(16))           # Manifested / Not Manifested
    manifest_date: Mapped[dt.date | None] = mapped_column(Date)
    docs_with_broker: Mapped[str | None] = mapped_column(String(3))      # Yes / No
    commodity: Mapped[str | None] = mapped_column(String(255))
    consignee_contact: Mapped[str | None] = mapped_column(String(255))
    closed_per_old_tracker: Mapped[str | None] = mapped_column(String(32))

    # customs
    bayan_no: Mapped[str | None] = mapped_column(String(32))
    trml: Mapped[str | None] = mapped_column(String(32))
    bayan_issued_date: Mapped[dt.date | None] = mapped_column(Date)

    # shipping line
    shipping_line_status: Mapped[str | None] = mapped_column(String(64))
    do_collected_date: Mapped[dt.date | None] = mapped_column(Date)
    detention_extension: Mapped[str | None] = mapped_column(String(64))

    # terminal
    mawani: Mapped[str | None] = mapped_column(String(32))
    fasah_status: Mapped[str | None] = mapped_column(String(64))         # STORED value; UI shows "D/O Not Linked" while D/O date empty
    terminal_invoice: Mapped[str | None] = mapped_column(String(32))
    duty_fees_paid_date: Mapped[dt.date | None] = mapped_column(Date)

    archived: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    archived_at: Mapped[dt.datetime | None] = mapped_column(DateTime)

    consignee: Mapped[Consignee | None] = relationship(lazy="joined")
    containers: Mapped[list[SeaContainer]] = relationship(
        back_populates="shipment", cascade="all, delete-orphan", order_by="SeaContainer.position", lazy="selectin"
    )


class SeaContainer(Base):
    __tablename__ = "sea_containers"
    id: Mapped[int] = mapped_column(primary_key=True)
    shipment_id: Mapped[int] = mapped_column(ForeignKey("sea_shipments.id", ondelete="CASCADE"), index=True)
    position: Mapped[int] = mapped_column(Integer, default=0)
    container_no: Mapped[str] = mapped_column(String(16), default="TBA", index=True)   # ^([A-Z]{4}[0-9]{7}|TBA|LCL)$
    pullout_from_port_date: Mapped[dt.date | None] = mapped_column(Date)
    last_return_date: Mapped[dt.date | None] = mapped_column(Date)
    empty_cntr_status: Mapped[str | None] = mapped_column(String(32))
    empty_return_date: Mapped[dt.date | None] = mapped_column(Date)
    delivery_location: Mapped[str | None] = mapped_column(String(64))
    seal_no: Mapped[str | None] = mapped_column(String(64))
    gross_wt_kg: Mapped[float | None] = mapped_column(Float)
    pod_url: Mapped[str | None] = mapped_column(String(512))

    shipment: Mapped[SeaShipment] = relationship(back_populates="containers")


# ───────────────────────────── air ─────────────────────────────
class AirShipment(Stamped, Base):
    __tablename__ = "air_shipments"
    id: Mapped[int] = mapped_column(primary_key=True)
    sort_index: Mapped[int] = mapped_column(Integer, default=0, index=True)

    jop: Mapped[str | None] = mapped_column(String(32), index=True)
    consignee_id: Mapped[int | None] = mapped_column(ForeignKey("consignees.id"))
    mawb_hawb_no: Mapped[str] = mapped_column(String(16), unique=True, index=True)   # ^[0-9]{3}-[0-9]{8}$
    pieces: Mapped[int | None] = mapped_column(Integer)
    gross_wt_kg: Mapped[float | None] = mapped_column(Float)
    airport: Mapped[str | None] = mapped_column(String(8))
    pre_alert_status: Mapped[str | None] = mapped_column(String(64))
    gha: Mapped[str | None] = mapped_column(String(64))                  # synced from AWB prefix on write; read live
    eta: Mapped[dt.date | None] = mapped_column(Date, index=True)
    bayan_no: Mapped[str | None] = mapped_column(String(32))
    bayan_issued_date: Mapped[dt.date | None] = mapped_column(Date)
    do_status: Mapped[str | None] = mapped_column(String(32))
    duty_fees_paid_date: Mapped[dt.date | None] = mapped_column(Date)
    fasah_status: Mapped[str | None] = mapped_column(String(64))
    gha_payment: Mapped[str | None] = mapped_column(String(32))
    cargo_status: Mapped[str | None] = mapped_column(String(32))
    cargo_collected_date: Mapped[dt.date | None] = mapped_column(Date)
    delivered_to_client_date: Mapped[dt.date | None] = mapped_column(Date)
    remarks: Mapped[str | None] = mapped_column(Text)
    delivery_location: Mapped[str | None] = mapped_column(String(64))
    pod_url: Mapped[str | None] = mapped_column(String(512))

    archived: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    archived_at: Mapped[dt.datetime | None] = mapped_column(DateTime)

    consignee: Mapped[Consignee | None] = relationship(lazy="joined")


class NotificationLog(Base):
    __tablename__ = "notification_log"
    id: Mapped[int] = mapped_column(primary_key=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=_utcnow)
    kind: Mapped[str] = mapped_column(String(32))
    subject: Mapped[str] = mapped_column(String(255))
    recipients: Mapped[str | None] = mapped_column(String(512))
    delivered: Mapped[bool] = mapped_column(Boolean, default=False)
    error: Mapped[str | None] = mapped_column(Text)


# ───────────────────────────── users & roles ─────────────────────────────
class Role(Base):
    __tablename__ = "roles"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(128), unique=True, index=True)
    description: Mapped[str | None] = mapped_column(String(255))
    permissions: Mapped[str] = mapped_column(Text, default="{}")
    is_system: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=_utcnow)
    updated_at: Mapped[dt.datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)


class AppUser(Base):
    __tablename__ = "app_users"
    id: Mapped[int] = mapped_column(primary_key=True)
    full_name: Mapped[str] = mapped_column(String(128))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    username: Mapped[str | None] = mapped_column(String(64), unique=True, index=True)
    password_hash: Mapped[str | None] = mapped_column(Text)
    role_id: Mapped[int | None] = mapped_column(ForeignKey("roles.id", ondelete="SET NULL"), index=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_developer: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=_utcnow)
    updated_at: Mapped[dt.datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)


class UserSession(Base):
    __tablename__ = "user_sessions"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("app_users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[dt.datetime] = mapped_column(DateTime, index=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=_utcnow)
