from __future__ import annotations

import os

from fastapi import APIRouter, Request, Response

from app.proxy import proxy_request

router = APIRouter(prefix="/api/v1", tags=["Audit & System Health"])

AUDIT_HEALTH_SERVICE_URL = os.getenv(
    "AUDIT_HEALTH_SERVICE_URL", "http://127.0.0.1:8001"
).rstrip("/")


@router.get("/system/health")
async def system_health(request: Request) -> Response:
    """Proxy aggregated system health checks to audit_health_service."""
    return await proxy_request(
        request,
        AUDIT_HEALTH_SERVICE_URL,
        "/api/v1/system/health",
        "audit_health_service",
    )


@router.get("/audit-logs")
async def list_audit_logs(request: Request) -> Response:
    """Proxy audit log listing to audit_health_service."""
    return await proxy_request(
        request,
        AUDIT_HEALTH_SERVICE_URL,
        "/api/v1/audit-logs",
        "audit_health_service",
    )


@router.post("/audit-logs")
async def create_audit_log(request: Request) -> Response:
    """Proxy audit log creation to audit_health_service."""
    return await proxy_request(
        request,
        AUDIT_HEALTH_SERVICE_URL,
        "/api/v1/audit-logs",
        "audit_health_service",
    )
