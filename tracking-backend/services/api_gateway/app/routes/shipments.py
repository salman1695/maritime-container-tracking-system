from __future__ import annotations

import os

from fastapi import APIRouter, Query, Request, Response

from app.proxy import proxy_request

router = APIRouter(prefix="/api/v1", tags=["Shipments"])

SHIPMENT_SERVICE_URL = os.getenv(
    "SHIPMENT_SERVICE_URL", "http://127.0.0.1:8002"
).rstrip("/")


@router.post("/shipments/track")
async def track_shipment(
    request: Request,
    tracking_number: str = Query(
        ...,
        min_length=4,
        max_length=64,
        description="BL/MBL or Container Number (required)",
    ),
    sealine: str | None = Query(
        default=None,
        max_length=64,
        description="Optional carrier SCAC code (leave empty for auto-detect)",
    ),
    force_refresh: bool = Query(default=False),
) -> Response:
    """Proxy BL/MBL and container tracking requests to shipment_service."""
    return await proxy_request(
        request,
        SHIPMENT_SERVICE_URL,
        "/api/v1/shipments/track",
        "shipment_service",
        timeout=30.0,
    )
