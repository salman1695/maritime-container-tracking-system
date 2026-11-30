from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.schemas.history import ReferenceType

AlertType = Literal["MILESTONE_UPDATE", "ETA_CHANGED", "VESSEL_UPDATED"]
AlertSeverity = Literal["INFO", "WARNING"]


class SafeCubeWebhookPayload(BaseModel):
    """Normalized/incoming SafeCube webhook payload for milestone and ETA updates."""

    tenant_id: str = Field(default="default", min_length=1, max_length=64)
    reference_number: str = Field(..., min_length=2, max_length=64)
    reference_type: ReferenceType = "container"
    sealine_code: str | None = Field(default=None, max_length=32)
    vessel_name: str | None = Field(default=None, max_length=128)
    origin_port: str | None = Field(default=None, max_length=128)
    destination_port: str | None = Field(default=None, max_length=128)
    current_milestone: str | None = Field(default=None, max_length=128)
    completed_steps_count: int = Field(default=0, ge=0, le=8)
    eta: datetime | None = None
    event_time: datetime | None = None
    raw_event: dict[str, Any] | None = None

    @field_validator("reference_number")
    @classmethod
    def normalize_ref(cls, value: str) -> str:
        """Normalize reference number."""
        cleaned = value.strip().upper()
        if not cleaned:
            raise ValueError("reference_number must not be blank")
        return cleaned

    @field_validator("sealine_code")
    @classmethod
    def normalize_sealine(cls, value: str | None) -> str | None:
        """Normalize optional sealine code."""
        if value is None:
            return None
        cleaned = value.strip().upper()
        return cleaned or None


class AlertItemResponse(BaseModel):
    """Serialized alert item for the Alerts feed."""

    id: UUID
    tenant_id: str
    reference_number: str
    reference_type: ReferenceType
    alert_type: AlertType
    severity: AlertSeverity
    title: str
    message: str
    old_value: str | None
    new_value: str | None
    is_read: bool
    event_time: datetime
    created_at: datetime


class AlertListResponse(BaseModel):
    """Alerts feed response."""

    items: list[AlertItemResponse]
    total: int
    unread_count: int


class WebhookIngestResponse(BaseModel):
    """Result after comparing webhook payload against stored snapshot."""

    status: str
    reference_number: str
    alerts_generated: int
    alerts: list[AlertItemResponse]