from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class VesselTrackRequest(BaseModel):
    """Input payload for single-vessel lookup by name, IMO, or MMSI."""

    query: str = Field(..., min_length=1, max_length=128)
    search_type: Literal["auto", "imo", "mmsi", "name"] = "auto"


class VesselPosition(BaseModel):
    """Latest AIS position and movement telemetry for a vessel."""

    latitude: float | None = None
    longitude: float | None = None
    speed_knots: float | None = None
    course_deg: float | None = None
    heading_deg: int | None = None
    nav_status: str | None = None
    recorded_at: datetime | None = None


class PortSchedule(BaseModel):
    """Voyage destination and last/next port details when available from AIS."""

    voyage_destination: str | None = None
    last_port: str | None = None
    next_port: str | None = None
    eta: datetime | None = None


class CoverageStatus(BaseModel):
    """Terrestrial AIS coverage status and out-of-range notice."""

    in_terrestrial_range: bool = False
    is_out_of_range: bool = True
    status_code: Literal["TRACKED", "OUT_OF_RANGE", "NOT_FOUND"] = "OUT_OF_RANGE"
    coverage_notice: str


class VesselMapPoint(BaseModel):
    """Map pin representing current vessel position."""

    label: str
    point_type: Literal["current"] = "current"
    latitude: float
    longitude: float
    timestamp: datetime | None = None


class VesselMapData(BaseModel):
    """Map payload for rendering live or last-known vessel location."""

    provider: str = "aisstream_terrestrial"
    points: list[VesselMapPoint] = Field(default_factory=list)


class VesselTrackResponse(BaseModel):
    """Normalized response for single-vessel terrestrial AIS tracking."""

    query: str
    resolved_search_type: Literal["imo", "mmsi", "name"]
    vessel_name: str | None = None
    imo: int | None = None
    mmsi: int | None = None
    call_sign: str | None = None
    ship_type: str | None = None
    cached: bool = False
    position: VesselPosition = Field(default_factory=VesselPosition)
    schedule: PortSchedule = Field(default_factory=PortSchedule)
    coverage: CoverageStatus
    map_data: VesselMapData = Field(default_factory=VesselMapData)