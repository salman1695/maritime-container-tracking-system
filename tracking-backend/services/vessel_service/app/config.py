from __future__ import annotations

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Environment-driven settings for the terrestrial vessel tracking service."""

    service_name: str = "vessel_service"
    service_port: int = 8003
    environment: str = "development"

    aisstream_api_key: str = ""
    aisstream_ws_url: str = "wss://stream.aisstream.io/v0/stream"
    ais_listen_timeout_seconds: float = 8.0

    redis_url: str = "redis://localhost:6379/0"
    vessel_cache_ttl_seconds: int = 120

    audit_service_url: str = "http://localhost:8001"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    """Return a cached Settings instance."""
    return Settings()