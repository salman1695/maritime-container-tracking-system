from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db_session
from app.schemas.history import (
    ReferenceType,
    SearchHistoryItemResponse,
    SearchHistoryListResponse,
    SearchHistoryRecordRequest,
)
from app.services.history_service import HistoryService

router = APIRouter(prefix="/history", tags=["Search History"])


@router.post("/record", response_model=SearchHistoryItemResponse)
async def record_search_history(
    payload: SearchHistoryRecordRequest,
    session: AsyncSession = Depends(get_db_session),
) -> SearchHistoryItemResponse:
    """Record or deduplicate a shipment search event."""
    service = HistoryService(session)
    return await service.record_search(payload)


@router.get("", response_model=SearchHistoryListResponse)
async def list_search_history(
    tenant_id: str = Query(default="default", min_length=1, max_length=64),
    reference_type: ReferenceType | None = Query(default=None),
    reference_number: str | None = Query(default=None, max_length=64),
    limit: int = Query(default=50, ge=1, le=200),
    session: AsyncSession = Depends(get_db_session),
) -> SearchHistoryListResponse:
    """List deduplicated shipment searches."""
    service = HistoryService(session)
    return await service.list_history(
        tenant_id=tenant_id,
        reference_type=reference_type,
        reference_number=reference_number,
        limit=limit,
    )