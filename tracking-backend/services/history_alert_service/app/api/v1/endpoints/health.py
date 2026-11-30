from __future__ import annotations

from typing import Any

from fastapi import APIRouter
from sqlalchemy import text

from app.core.config import get_settings
from app.db.session import AsyncSessionLocal
from app.services.cache_service import CacheService

router = APIRouter(tags=["Health"])


@router.get("/health")
async def health_check() -> dict[str, Any]:
    """Return service health along with PostgreSQL and Redis connectivity checks."""
    settings = get_settings()

    db_status = "up"
    try:
        async with AsyncSessionLocal() as session:
            await session.execute(text("SELECT 1"))
    except Exception as exc:
        db_status = f"down: {exc}"

    redis_status = "up"
    cache = CacheService(settings.redis_url)
    try:
        client = await cache._get_client()
        await client.ping()
    except Exception as exc:
        redis_status = f"down: {exc}"
    finally:
        await cache.close()

    overall_status = "healthy" if db_status == "up" and redis_status == "up" else "degraded"
    return {
        "service": settings.service_name,
        "version": settings.service_version,
        "environment": settings.environment,
        "status": overall_status,
        "checks": {
            "postgresql": db_status,
            "redis": redis_status,
        },
    }