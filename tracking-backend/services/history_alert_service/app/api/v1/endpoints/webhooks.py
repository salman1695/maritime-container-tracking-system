from __future__ import annotations

import httpx
from fastapi import APIRouter, BackgroundTasks, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import verify_safecube_webhook
from app.db.session import get_db_session
from app.schemas.webhook_alert import SafeCubeWebhookPayload, WebhookIngestResponse
from app.services.alert_engine import AlertEngine

router = APIRouter(prefix="/webhooks", tags=["Webhooks"])


async def _emit_audit_event(payload: SafeCubeWebhookPayload, alerts_count: int) -> None:
    """Send non-blocking audit log event if audit service is enabled."""
    settings = get_settings()
    if not settings.audit_logging_enabled:
        return
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            await client.post(
                f"{settings.audit_service_url.rstrip('/')}/api/v1/audit/logs",
                json={
                    "service": settings.service_name,
                    "action": "safecube_webhook_processed",
                    "entity_type": payload.reference_type,
                    "entity_id": payload.reference_number,
                    "metadata": {
                        "tenant_id": payload.tenant_id,
                        "milestone": payload.current_milestone,
                        "eta": payload.eta.isoformat() if payload.eta else None,
                        "alerts_generated": alerts_count,
                    },
                },
            )
    except Exception:
        return


@router.post(
    "/safecube",
    response_model=WebhookIngestResponse,
    dependencies=[Depends(verify_safecube_webhook)],
)
async def receive_safecube_webhook(
    payload: SafeCubeWebhookPayload,
    background_tasks: BackgroundTasks,
    session: AsyncSession = Depends(get_db_session),
) -> WebhookIngestResponse:
    """Ingest SafeCube webhook payload, diff against stored state, and generate alerts."""
    engine = AlertEngine(session)
    result = await engine.process_webhook(payload)
    background_tasks.add_task(_emit_audit_event, payload, result.alerts_generated)
    return result