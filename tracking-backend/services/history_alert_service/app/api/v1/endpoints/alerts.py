from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db_session
from app.schemas.webhook_alert import AlertItemResponse, AlertListResponse
from app.services.alert_engine import AlertEngine

router = APIRouter(prefix="/alerts", tags=["Shipment Alerts"])


@router.get("", response_model=AlertListResponse)
async def list_alerts(
    tenant_id: str = Query(default="default", min_length=1, max_length=64),
    reference_number: str | None = Query(default=None, max_length=64),
    unread_only: bool = Query(default=False),
    limit: int = Query(default=50, ge=1, le=200),
    session: AsyncSession = Depends(get_db_session),
) -> AlertListResponse:
    """Retrieve milestone and ETA alerts feed."""
    engine = AlertEngine(session)
    return await engine.list_alerts(
        tenant_id=tenant_id,
        reference_number=reference_number,
        unread_only=unread_only,
        limit=limit,
    )


@router.patch("/{alert_id}/read", response_model=AlertItemResponse)
async def mark_alert_read(
    alert_id: str,
    session: AsyncSession = Depends(get_db_session),
) -> AlertItemResponse:
    """Mark an alert as read."""
    engine = AlertEngine(session)
    updated = await engine.mark_as_read(alert_id)
    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Alert not found",
        )
    return updated