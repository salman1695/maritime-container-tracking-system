from __future__ import annotations

import os
from contextlib import asynccontextmanager
from pathlib import Path
import sys
from typing import Any

from fastapi import FastAPI
from sqlalchemy import text

# Allow importing the root `shared` package from any service directory
BACKEND_ROOT = Path(__file__).resolve().parents[3]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from shared.constants import build_health_payload  # noqa: E402

from app.api.v1.router import api_router  # noqa: E402
from app.core.config import get_settings  # noqa: E402
from app.db.session import AsyncSessionLocal, Base, engine  # noqa: E402
from app.services.cache_service import CacheService  # noqa: E402

settings = get_settings()
SERVICE_NAME = os.getenv("SERVICE_NAME", settings.service_name)
APP_ENV = os.getenv("APP_ENV", settings.environment)


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Initialize database tables on startup and dispose engine on shutdown."""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield
    await engine.dispose()


app = FastAPI(
    title=f"{SERVICE_NAME} API",
    version=settings.service_version,
    lifespan=lifespan,
)


@app.get("/health")
async def health_check() -> dict[str, Any]:
    """Return standard health status for this microservice."""
    dependencies: dict[str, Any] = {}

    try:
        async with AsyncSessionLocal() as session:
            await session.execute(text("SELECT 1"))
        dependencies["postgresql"] = "up"
    except Exception as exc:
        dependencies["postgresql"] = f"down: {exc}"

    cache = CacheService(settings.redis_url)
    try:
        client = await cache._get_client()
        await client.ping()
        dependencies["redis"] = "up"
    except Exception as exc:
        dependencies["redis"] = f"down: {exc}"
    finally:
        await cache.close()

    return build_health_payload(
        service_name=SERVICE_NAME,
        app_env=APP_ENV,
        dependencies=dependencies,
    )


app.include_router(api_router)