from __future__ import annotations

import os

from fastapi import APIRouter, Request, Response

from app.proxy import proxy_request

router = APIRouter(prefix="/api/v1", tags=["History & Alerts"])

HISTORY_ALERT_SERVICE_URL = os.getenv(
    "HISTORY_ALERT_SERVICE_URL", "http://127.0.0.1:8005"
).rstrip("/")


@router.get("/history")
async def list_history(request: Request) -> Response:
    """Proxy search history listing to history_alert_service."""
    return await proxy_request(
        request, HISTORY_ALERT_SERVICE_URL, "/api/v1/history", "history_alert_service"
    )


@router.post("/history/record")
async def record_history(request: Request) -> Response:
    """Proxy search history recording to history_alert_service."""
    return await proxy_request(
        request,
        HISTORY_ALERT_SERVICE_URL,
        "/api/v1/history/record",
        "history_alert_service",
    )


@router.get("/alerts")
async def list_alerts(request: Request) -> Response:
    """Proxy alerts listing to history_alert_service."""
    return await proxy_request(
        request, HISTORY_ALERT_SERVICE_URL, "/api/v1/alerts", "history_alert_service"
    )


@router.patch("/alerts/{alert_id}/read")
async def mark_alert_read(alert_id: str, request: Request) -> Response:
    """Proxy alert read-state update to history_alert_service."""
    return await proxy_request(
        request,
        HISTORY_ALERT_SERVICE_URL,
        f"/api/v1/alerts/{alert_id}/read",
        "history_alert_service",
    )


@router.post("/webhooks/safecube")
async def safecube_webhook(request: Request) -> Response:
    """Proxy SafeCube webhook ingestion to history_alert_service."""
    return await proxy_request(
        request,
        HISTORY_ALERT_SERVICE_URL,
        "/api/v1/webhooks/safecube",
        "history_alert_service",
    )
