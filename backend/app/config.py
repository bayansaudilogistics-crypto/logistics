import datetime as dt
from functools import lru_cache
from typing import Any

from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import field_validator


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "sqlite+aiosqlite:///./tracker.db"
    auto_create_tables: bool = True          # dev convenience; use `alembic upgrade head` in production
    timezone: str = "Asia/Riyadh"
    frozen_today: dt.date | None = None      # demo / tests: pretend today is this date
    pod_dir: str = "./pods"
    frontend_dist: str = "../frontend/dist"
    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]

    scheduler_enabled: bool = True
    bayan_alert_days: str = "*"
    archive_after_days: int = 7

    fasah_backend: str = "mock"              # mock | http
    fasah_base_url: str = ""
    fasah_api_key: str = ""
    fasah_mock_manifested: str = ""          # comma separated BL numbers the mock reports as manifested

    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = "tracker@example.com"
    alert_recipients: str = ""

    arabic_font_path: str = ""

    @field_validator("database_url", mode="before")
    @classmethod
    def async_postgres_url(cls, value: Any) -> Any:
        if isinstance(value, str):
            if value.startswith("postgres://"):
                return value.replace("postgres://", "postgresql+asyncpg://", 1)
            if value.startswith("postgresql://"):
                return value.replace("postgresql://", "postgresql+asyncpg://", 1)
        return value

    @field_validator("frozen_today", mode="before")
    @classmethod
    def empty_frozen_today(cls, value: Any) -> Any:
        return None if value is None or (isinstance(value, str) and not value.strip()) else value


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
