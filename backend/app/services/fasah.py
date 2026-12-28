"""Pluggable FASAH manifest lookup.

`FASAH_BACKEND=mock` (default) works offline. To go live, implement `HttpFasahClient.lookup`
(or add your own class) and set FASAH_BACKEND=http plus FASAH_BASE_URL / FASAH_API_KEY."""
from __future__ import annotations

import datetime as dt
from dataclasses import dataclass
from typing import Protocol

from app.config import settings
from app.services import dates


@dataclass
class ManifestResult:
    manifested: bool
    manifest_date: dt.date | None = None


class FasahClient(Protocol):
    async def lookup(self, bl_no: str, eta: dt.date | None) -> ManifestResult: ...


class MockFasahClient:
    """Offline stand-in. Reports BLs listed in FASAH_MOCK_MANIFESTED as manifested; if that list is empty,
    any BL whose ETA has been reached counts as manifested today (so the button visibly does something in demos)."""

    async def lookup(self, bl_no: str, eta: dt.date | None) -> ManifestResult:
        listed = {x.strip().upper() for x in settings.fasah_mock_manifested.split(",") if x.strip()}
        today = dates.today()
        if listed:
            return ManifestResult(bl_no.upper() in listed, today if bl_no.upper() in listed else None)
        hit = bool(eta and eta <= today)
        return ManifestResult(hit, today if hit else None)


class HttpFasahClient:
    def __init__(self) -> None:
        self.base_url, self.api_key = settings.fasah_base_url, settings.fasah_api_key

    async def lookup(self, bl_no: str, eta: dt.date | None) -> ManifestResult:
        # Example shape - adapt to the real FASAH / broker gateway you are licensed to use:
        #   async with httpx.AsyncClient(base_url=self.base_url, headers={"Authorization": f"Bearer {self.api_key}"}) as c:
        #       r = await c.get("/manifests", params={"bl": bl_no}); r.raise_for_status()
        #       data = r.json(); return ManifestResult(data["manifested"], dt.date.fromisoformat(data["date"]) if data.get("date") else None)
        raise NotImplementedError("Implement HttpFasahClient.lookup for your FASAH gateway")


def get_client() -> FasahClient:
    return HttpFasahClient() if settings.fasah_backend == "http" else MockFasahClient()
