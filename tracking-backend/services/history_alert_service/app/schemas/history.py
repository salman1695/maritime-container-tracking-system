from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

ReferenceType = Literal["bl", "mbl", "container"]


class SearchHistoryRecordRequest(BaseModel):
    """Request payload to upsert deduplicated search history."""

    tenant_id: str = Field(default="default", min_length=1, max_length=64)
    reference_number: str = Field(..., min_length=2, max_length=64)
    reference_type: ReferenceType
    sealine_code: str | None = Field(default=None, max_length=32)
    external_job_id: str | None = Field(default=None, max_length=128)
    last_status_summary: str | None = Field(default=None, max_length=128)

    @field_validator("reference_number")
    @classmethod
    def normalize_reference_number(cls, value: str) -> str:
        """Normalize shipment reference number to uppercase without surrounding spaces."""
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


class SearchHistoryItemResponse(BaseModel):
    """Serialized deduplicated search history item."""

    id: UUID
    tenant_id: str
    reference_number: str
    reference_type: ReferenceType
    sealine_code: str | None
    external_job_id: str | None
    last_status_summary: str | None
    search_count: int
    first_searched_at: datetime
    last_searched_at: datetime


class SearchHistoryListResponse(BaseModel):
    """Paginated/filtered search history collection."""

    items: list[SearchHistoryItemResponse]
    total: int