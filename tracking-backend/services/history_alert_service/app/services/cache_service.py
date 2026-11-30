from __future__ import annotations

import json
from typing import Any

import redis.asyncio as aioredis

from app.core.config import get_settings


class CacheService:
    """Async Redis helper for invalidating stale shipment cache and caching recent alerts."""

    def __init__(self, redis_url: str | None = None) -> None:
        settings = get_settings()
        self._redis_url = redis_url or settings.redis_url
        self._shipment_prefix = settings.shipment_cache_key_prefix
        self._alerts_ttl = settings.alerts_cache_ttl_seconds
        self._client: aioredis.Redis | None = None

    async def _get_client(self) -> aioredis.Redis:
        """Lazily initialize Redis client."""
        if self._client is None:
            self._client = aioredis.from_url(self._redis_url, decode_responses=True)
        return self._client

    async def invalidate_shipment_cache(self, reference_number: str) -> None:
        """Delete cached shipment lookup entries matching reference_number."""
        try:
            client = await self._get_client()
            pattern = f"{self._shipment_prefix}*{reference_number.strip().upper()}*"
            keys: list[str] = []
            async for key in client.scan_iter(match=pattern):
                keys.append(key)
            if keys:
                await client.delete(*keys)
        except Exception:
            # Cache invalidation should never break webhook or history processing.
            return

    async def set_recent_alerts(self, tenant_id: str, alerts_data: list[dict[str, Any]]) -> None:
        """Store serialized recent alerts for a tenant with TTL."""
        try:
            client = await self._get_client()
            cache_key = f"alerts:recent:{tenant_id}"
            await client.set(cache_key, json.dumps(alerts_data, default=str), ex=self._alerts_ttl)
        except Exception:
            return

    async def close(self) -> None:
        """Close Redis connection pool."""
        if self._client is not None:
            await self._client.aclose()
            self._client = None