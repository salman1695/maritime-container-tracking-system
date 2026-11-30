from __future__ import annotations

import os

import httpx
from fastapi import APIRouter, HTTPException, Request, Response, status

router = APIRouter(prefix="/api/v1", tags=["History & Alerts"])

HISTORY_ALERT_SERVICE_URL = os.getenv(
    "HISTORY_ALERT_SERVICE_URL", "http://localhost:8005"
).rstrip("/")


async def _proxy(request: Request, path: str) -> Response:
    url = f"{HISTORY_ALERT_SERVICE_URL}{path}"
    headers = {
        key: value
        for key, value in request.headers.items()
        if key.lower() not in {"host", "content-length"}
    }
    body = await request.body()

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            upstream = await client.request(
                method=request.method,
                url=url,
                params=request.query_params,
                headers=headers,
                content=body if body else None,
            )
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"history_alert_service unreachable: {exc}",
        ) from exc

    excluded = {"content-encoding", "content-length", "transfer-encoding", "connection"}
    resp_headers = {
        key: value
        for key, value in upstream.headers.items()
        if key.lower() not in excluded
    }
    return Response(
        content=upstream.content,
        status_code=upstream.status_code,
        headers=resp_headers,
        media_type=upstream.headers.get("content-type"),
    )


@router.get("/history")
async def list_history(request: Request) -> Response:
    return await _proxy(request, "/api/v1/history")


@router.post("/history/record")
async def record_history(request: Request) -> Response:
    return await _proxy(request, "/api/v1/history/record")


@router.get("/alerts")
async def list_alerts(request: Request) -> Response:
    return await _proxy(request, "/api/v1/alerts")


@router.patch("/alerts/{alert_id}/read")
async def mark_alert_read(alert_id: str, request: Request) -> Response:
    return await _proxy(request, f"/api/v1/alerts/{alert_id}/read")


@router.post("/webhooks/safecube")
async def safecube_webhook(request: Request) -> Response:
    return await _proxy(request, "/api/v1/webhooks/safecube")