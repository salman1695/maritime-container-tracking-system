from __future__ import annotations

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Centralized environment configuration for history_alert_service."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    service_name: str = "history_alert_service"
    service_version: str = "0.1.0"
    service_host: str = "0.0.0.0"
    service_port: int = 8005
    environment: str = "development"

    database_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/tracking_db"
    redis_url: str = "redis://localhost:6379/0"
    shipment_cache_key_prefix: str = "shipment:track:"
    alerts_cache_ttl_seconds: int = 120

    safecube_webhook_secret: str = ""
    audit_service_url: str = "http://localhost:8002"
    audit_logging_enabled: bool = True


@lru_cache
def get_settings() -> Settings:
    """Return cached Settings instance."""
    return Settings()