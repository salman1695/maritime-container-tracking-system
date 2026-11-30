from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import (
    Boolean,
    DateTime,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


def utc_now() -> datetime:
    """Return current UTC timestamp."""
    return datetime.now(timezone.utc)


class SearchHistory(Base):
    """Deduplicated search history per shipment reference."""

    __tablename__ = "search_history"
    __table_args__ = (
        UniqueConstraint(
            "tenant_id",
            "reference_type",
            "reference_number",
            "sealine_code",
            name="uq_search_history_dedup",
        ),
        Index("idx_search_history_last_searched", "tenant_id", "last_searched_at"),
        Index("idx_search_history_ref", "reference_number"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    tenant_id: Mapped[str] = mapped_column(String(64), nullable=False, default="default")
    reference_number: Mapped[str] = mapped_column(String(64), nullable=False)
    reference_type: Mapped[str] = mapped_column(String(16), nullable=False)
    sealine_code: Mapped[str | None] = mapped_column(String(32), nullable=True)
    external_job_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    last_status_summary: Mapped[str | None] = mapped_column(String(128), nullable=True)
    search_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    first_searched_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    last_searched_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )


class ShipmentStateSnapshot(Base):
    """Latest known shipment state snapshot for webhook diffing."""

    __tablename__ = "shipment_state_snapshots"
    __table_args__ = (
        UniqueConstraint(
            "tenant_id",
            "reference_number",
            "sealine_code",
            name="uq_snapshot_ref",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    tenant_id: Mapped[str] = mapped_column(String(64), nullable=False, default="default")
    reference_number: Mapped[str] = mapped_column(String(64), nullable=False)
    reference_type: Mapped[str] = mapped_column(String(16), nullable=False)
    sealine_code: Mapped[str | None] = mapped_column(String(32), nullable=True)
    vessel_name: Mapped[str | None] = mapped_column(String(128), nullable=True)
    origin_port: Mapped[str | None] = mapped_column(String(128), nullable=True)
    destination_port: Mapped[str | None] = mapped_column(String(128), nullable=True)
    current_milestone: Mapped[str | None] = mapped_column(String(128), nullable=True)
    completed_steps_count: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=0)
    eta: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_payload: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )


class ShipmentAlert(Base):
    """Readable alerts generated on milestone or ETA changes."""

    __tablename__ = "shipment_alerts"
    __table_args__ = (
        Index("idx_shipment_alerts_feed", "tenant_id", "created_at"),
        Index("idx_shipment_alerts_ref", "reference_number"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    tenant_id: Mapped[str] = mapped_column(String(64), nullable=False, default="default")
    reference_number: Mapped[str] = mapped_column(String(64), nullable=False)
    reference_type: Mapped[str] = mapped_column(String(16), nullable=False)
    alert_type: Mapped[str] = mapped_column(String(32), nullable=False)
    severity: Mapped[str] = mapped_column(String(16), nullable=False, default="INFO")
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    old_value: Mapped[str | None] = mapped_column(String(255), nullable=True)
    new_value: Mapped[str | None] = mapped_column(String(255), nullable=True)
    is_read: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    event_time: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )