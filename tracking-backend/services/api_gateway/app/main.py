from __future__ import annotations

import os
from pathlib import Path
import sys

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

# Allow importing the root `shared` package from any service directory
BACKEND_ROOT = Path(__file__).resolve().parents[3]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from shared.constants import build_health_payload  # noqa: E402
from app.routes.audit_health import router as audit_health_router  # noqa: E402
from app.routes.history_alerts import router as history_alerts_router  # noqa: E402
from app.routes.shipments import router as shipments_router  # noqa: E402

SERVICE_NAME = os.getenv("SERVICE_NAME", "api_gateway")
APP_ENV = os.getenv("APP_ENV", "development")
CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
    ).split(",")
    if origin.strip()
]

app = FastAPI(title="Maritime Tracking API Gateway", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health_check() -> dict:
    """Return standard health status for this microservice."""
    return build_health_payload(
        service_name=SERVICE_NAME,
        app_env=APP_ENV,
        dependencies={},
    )


app.include_router(shipments_router)
app.include_router(history_alerts_router)
app.include_router(audit_health_router)
