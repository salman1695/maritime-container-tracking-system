from __future__ import annotations

from datetime import datetime, timezone
from unittest.mock import AsyncMock

import pytest
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.db.session import Base
from app.schemas.history import SearchHistoryRecordRequest
from app.schemas.webhook_alert import SafeCubeWebhookPayload
from app.services.alert_engine import AlertEngine
from app.services.cache_service import CacheService
from app.services.history_service import HistoryService


@pytest.fixture
async def db_session():
    """Create an in-memory SQLite async session for isolated unit testing."""
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(
        bind=engine, class_=AsyncSession, expire_on_commit=False
    )
    async with session_factory() as session:
        yield session

    await engine.dispose()


@pytest.fixture
def noop_cache() -> CacheService:
    """Provide a cache service with mocked async methods."""
    cache = CacheService(redis_url="redis://localhost:6379/0")
    cache.invalidate_shipment_cache = AsyncMock(return_value=None)
    cache.set_recent_alerts = AsyncMock(return_value=None)
    cache.close = AsyncMock(return_value=None)
    return cache


@pytest.mark.asyncio
async def test_deduplicated_search_history_increments_count(db_session: AsyncSession) -> None:
    """Recording the same reference twice should increment search_count instead of duplicating."""
    service = HistoryService(db_session)

    first = await service.record_search(
        SearchHistoryRecordRequest(
            tenant_id="tenant-1",
            reference_number="msku1234567",
            reference_type="container",
            sealine_code="msku",
            last_status_summary="In Transit",
        )
    )
    second = await service.record_search(
        SearchHistoryRecordRequest(
            tenant_id="tenant-1",
            reference_number="MSKU1234567",
            reference_type="container",
            sealine_code="MSKU",
            last_status_summary="Arrived POD",
        )
    )

    assert first.search_count == 1
    assert second.search_count == 2
    assert second.reference_number == "MSKU1234567"

    listing = await service.list_history(tenant_id="tenant-1")
    assert listing.total == 1
    assert len(listing.items) == 1
    assert listing.items[0].search_count == 2


@pytest.mark.asyncio
async def test_webhook_generates_milestone_and_eta_alerts(
    db_session: AsyncSession, noop_cache: CacheService
) -> None:
    """Incoming webhook updates should detect milestone progression and ETA changes."""
    engine = AlertEngine(db_session, cache_service=noop_cache)

    initial_eta = datetime(2026, 12, 10, 12, 0, tzinfo=timezone.utc)
    updated_eta = datetime(2026, 12, 14, 18, 0, tzinfo=timezone.utc)

    first_res = await engine.process_webhook(
        SafeCubeWebhookPayload(
            tenant_id="tenant-1",
            reference_number="BL987654",
            reference_type="bl",
            sealine_code="CMAU",
            vessel_name="CMA CGM MARCO POLO",
            current_milestone="Loaded",
            completed_steps_count=3,
            eta=initial_eta,
        )
    )
    assert first_res.alerts_generated == 1
    assert first_res.alerts[0].alert_type == "MILESTONE_UPDATE"

    second_res = await engine.process_webhook(
        SafeCubeWebhookPayload(
            tenant_id="tenant-1",
            reference_number="BL987654",
            reference_type="bl",
            sealine_code="CMAU",
            vessel_name="CMA CGM MARCO POLO",
            current_milestone="Vessel Departure",
            completed_steps_count=4,
            eta=updated_eta,
        )
    )
    assert second_res.alerts_generated == 2
    alert_types = {a.alert_type for a in second_res.alerts}
    assert alert_types == {"MILESTONE_UPDATE", "ETA_CHANGED"}
    eta_alert = next(a for a in second_res.alerts if a.alert_type == "ETA_CHANGED")
    assert eta_alert.severity == "WARNING"

    feed = await engine.list_alerts(tenant_id="tenant-1", reference_number="BL987654")
    assert feed.total == 3
    assert feed.unread_count == 3
    noop_cache.invalidate_shipment_cache.assert_awaited_with("BL987654")