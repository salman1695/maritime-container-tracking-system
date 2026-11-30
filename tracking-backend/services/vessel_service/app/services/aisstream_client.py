from __future__ import annotations

import asyncio
import json
from datetime import datetime, timezone
from typing import Any

import websockets

from app.schemas import (
    CoverageStatus,
    PortSchedule,
    VesselMapData,
    VesselMapPoint,
    VesselPosition,
    VesselTrackResponse,
)

NAV_STATUS_MAP: dict[int, str] = {
    0: "Under way using engine",
    1: "At anchor",
    2: "Not under command",
    3: "Restricted manoeuvrability",
    4: "Constrained by her draught",
    5: "Moored",
    6: "Aground",
    7: "Engaged in fishing",
    8: "Under way sailing",
    15: "Undefined",
}


def resolve_search_type(query: str, requested_type: str = "auto") -> str:
    """Resolve lookup type ('imo', 'mmsi', or 'name') from query and hint."""
    if requested_type in {"imo", "mmsi", "name"}:
        return requested_type
    cleaned = query.strip()
    if cleaned.isdigit():
        if len(cleaned) == 7:
            return "imo"
        if len(cleaned) == 9:
            return "mmsi"
    return "name"


def _parse_ais_timestamp(raw_ts: Any) -> datetime | None:
    """Parse AISStream timestamp string into timezone-aware datetime."""
    if not raw_ts or not isinstance(raw_ts, str):
        return None
    normalized = raw_ts.strip().replace(" UTC", "+00:00").replace("Z", "+00:00")
    try:
        dt = datetime.fromisoformat(normalized)
        if dt.tzinfo is None:
            return dt.replace(tzinfo=timezone.utc)
        return dt
    except ValueError:
        return None


def _clean_ship_name(name: Any) -> str:
    """Normalize AIS ship names for reliable matching."""
    if not isinstance(name, str):
        return ""
    return " ".join(name.strip().upper().split())


class AISStreamClient:
    """Terrestrial AIS WebSocket client for single-vessel tracking via AISStream."""

    def __init__(
        self,
        api_key: str,
        ws_url: str = "wss://stream.aisstream.io/v0/stream",
        listen_timeout_seconds: float = 15.0,
    ) -> None:
        self.api_key = api_key.strip().strip('"')
        self.ws_url = ws_url
        self.listen_timeout_seconds = max(listen_timeout_seconds, 12.0)

    async def track_vessel(
        self,
        query: str,
        search_type: str = "auto",
    ) -> VesselTrackResponse:
        """Listen to AISStream terrestrial feed for a single vessel by name, IMO, or MMSI."""
        cleaned_query = query.strip()
        resolved_type = resolve_search_type(cleaned_query, search_type)

        if not self.api_key:
            return self._build_response(
                query=cleaned_query,
                resolved_type=resolved_type,
                matched=False,
                notice=(
                    "AISSTREAM_API_KEY is not configured. Unable to query terrestrial AIS stream; "
                    "vessel may be outside terrestrial coverage or unverified."
                ),
                telemetry={},
            )

        target_mmsi: int | None = int(cleaned_query) if resolved_type == "mmsi" and cleaned_query.isdigit() else None
        target_imo: int | None = int(cleaned_query) if resolved_type == "imo" and cleaned_query.isdigit() else None
        target_name: str = _clean_ship_name(cleaned_query) if resolved_type == "name" else ""

        telemetry: dict[str, Any] = {
            "vessel_name": cleaned_query.upper() if resolved_type == "name" else None,
            "imo": target_imo,
            "mmsi": target_mmsi,
            "call_sign": None,
            "ship_type": None,
            "latitude": None,
            "longitude": None,
            "speed_knots": None,
            "course_deg": None,
            "heading_deg": None,
            "nav_status": None,
            "recorded_at": None,
            "voyage_destination": None,
            "eta": None,
        }

        matched = False
        subscribe_msg: dict[str, Any] = {
            "APIKey": self.api_key,
            "BoundingBoxes": [[[-90.0, -180.0], [90.0, 180.0]]],
            "FilterMessageTypes": ["PositionReport", "ShipStaticData"],
        }
        if target_mmsi is not None:
            subscribe_msg["FiltersShipMMSI"] = [str(target_mmsi)]

        try:
            async with websockets.connect(
                self.ws_url,
                open_timeout=25.0,
                close_timeout=5.0,
                ping_interval=None,
            ) as ws:
                await ws.send(json.dumps(subscribe_msg))
                loop = asyncio.get_running_loop()
                deadline = loop.time() + self.listen_timeout_seconds

                while True:
                    remaining = deadline - loop.time()
                    if remaining <= 0:
                        break
                    try:
                        raw_msg = await asyncio.wait_for(ws.recv(), timeout=remaining)
                    except asyncio.TimeoutError:
                        break

                    if isinstance(raw_msg, bytes):
                        raw_msg = raw_msg.decode("utf-8", errors="ignore")

                    try:
                        packet = json.loads(raw_msg)
                    except json.JSONDecodeError:
                        continue

                    if not isinstance(packet, dict):
                        continue

                    if packet.get("MessageType") == "SubscriptionConfirmation":
                        continue

                    if self._consume_packet(
                        packet=packet,
                        resolved_type=resolved_type,
                        target_mmsi=target_mmsi,
                        target_imo=target_imo,
                        target_name=target_name,
                        telemetry=telemetry,
                    ):
                        matched = True
                        if telemetry.get("latitude") is not None and (
                            resolved_type != "imo" or telemetry.get("imo") == target_imo
                        ):
                            break
        except Exception as exc:
            return self._build_response(
                query=cleaned_query,
                resolved_type=resolved_type,
                matched=False,
                notice=(
                    f"Terrestrial AIS stream check did not complete in time ({type(exc).__name__}). "
                    "Vessel may be outside terrestrial AIS coverage or temporarily unreachable."
                ),
                telemetry=telemetry,
            )

        if matched and telemetry.get("latitude") is not None and telemetry.get("longitude") is not None:
            return self._build_response(
                query=cleaned_query,
                resolved_type=resolved_type,
                matched=True,
                notice="Live vessel position received within terrestrial AIS coverage.",
                telemetry=telemetry,
            )

        return self._build_response(
            query=cleaned_query,
            resolved_type=resolved_type,
            matched=False,
            notice=(
                "Vessel is currently outside terrestrial AIS range or has not transmitted a recent "
                "terrestrial AIS packet within the observation window (AISStream covers terrestrial "
                "stations only, not satellite AIS)."
            ),
            telemetry=telemetry,
        )

    def _consume_packet(
        self,
        packet: dict[str, Any],
        resolved_type: str,
        target_mmsi: int | None,
        target_imo: int | None,
        target_name: str,
        telemetry: dict[str, Any],
    ) -> bool:
        """Inspect a single AISStream message and update telemetry if it matches target."""
        meta = packet.get("MetaData") if isinstance(packet.get("MetaData"), dict) else {}
        msg_type = packet.get("MessageType")
        message_container = packet.get("Message") if isinstance(packet.get("Message"), dict) else {}

        pkt_mmsi = meta.get("MMSI")
        pkt_name = _clean_ship_name(meta.get("ShipName"))

        static_data = (
            message_container.get("ShipStaticData")
            if msg_type == "ShipStaticData" and isinstance(message_container.get("ShipStaticData"), dict)
            else {}
        )
        pos_report = (
            message_container.get("PositionReport")
            if msg_type == "PositionReport" and isinstance(message_container.get("PositionReport"), dict)
            else {}
        )

        pkt_imo = static_data.get("ImoNumber") or meta.get("IMO")
        if not pkt_name and static_data.get("Name"):
            pkt_name = _clean_ship_name(static_data.get("Name"))

        is_match = False
        if resolved_type == "mmsi" and target_mmsi is not None:
            is_match = pkt_mmsi == target_mmsi
        elif resolved_type == "imo" and target_imo is not None:
            is_match = pkt_imo == target_imo or (
                telemetry.get("mmsi") is not None and pkt_mmsi == telemetry.get("mmsi")
            )
        elif resolved_type == "name" and target_name:
            is_match = (bool(pkt_name) and (target_name == pkt_name or target_name in pkt_name)) or (
                telemetry.get("mmsi") is not None and pkt_mmsi == telemetry.get("mmsi")
            )

        if not is_match:
            return False

        if pkt_mmsi is not None:
            telemetry["mmsi"] = int(pkt_mmsi)
        if pkt_imo is not None and int(pkt_imo) > 0:
            telemetry["imo"] = int(pkt_imo)
        if pkt_name:
            telemetry["vessel_name"] = pkt_name
        if static_data.get("CallSign"):
            telemetry["call_sign"] = str(static_data["CallSign"]).strip()
        if static_data.get("Destination"):
            dest = str(static_data["Destination"]).strip()
            if dest:
                telemetry["voyage_destination"] = dest

        if pos_report:
            lat = pos_report.get("Latitude") if pos_report.get("Latitude") is not None else meta.get("latitude")
            lng = pos_report.get("Longitude") if pos_report.get("Longitude") is not None else meta.get("longitude")
            if lat is not None and lng is not None:
                telemetry["latitude"] = float(lat)
                telemetry["longitude"] = float(lng)
            if pos_report.get("Sog") is not None:
                telemetry["speed_knots"] = float(pos_report["Sog"])
            if pos_report.get("Cog") is not None:
                telemetry["course_deg"] = float(pos_report["Cog"])
            heading = pos_report.get("TrueHeading")
            if heading is not None and int(heading) != 511:
                telemetry["heading_deg"] = int(heading)
            nav_code = pos_report.get("NavigationalStatus")
            if nav_code is not None:
                telemetry["nav_status"] = NAV_STATUS_MAP.get(int(nav_code), f"Status {nav_code}")

            ts = _parse_ais_timestamp(meta.get("time_utc"))
            if ts is not None:
                telemetry["recorded_at"] = ts

        return True

    def _build_response(
        self,
        query: str,
        resolved_type: str,
        matched: bool,
        notice: str,
        telemetry: dict[str, Any],
    ) -> VesselTrackResponse:
        """Build standardized VesselTrackResponse with coverage status and map points."""
        lat = telemetry.get("latitude")
        lng = telemetry.get("longitude")
        recorded_at = telemetry.get("recorded_at")
        vessel_label = telemetry.get("vessel_name") or query.upper()

        points: list[VesselMapPoint] = []
        if matched and lat is not None and lng is not None:
            points.append(
                VesselMapPoint(
                    label=str(vessel_label),
                    point_type="current",
                    latitude=float(lat),
                    longitude=float(lng),
                    timestamp=recorded_at,
                )
            )

        coverage = CoverageStatus(
            in_terrestrial_range=matched,
            is_out_of_range=not matched,
            status_code="TRACKED" if matched else "OUT_OF_RANGE",
            coverage_notice=notice,
        )

        return VesselTrackResponse(
            query=query,
            resolved_search_type=resolved_type,  # type: ignore[arg-type]
            vessel_name=telemetry.get("vessel_name"),
            imo=telemetry.get("imo"),
            mmsi=telemetry.get("mmsi"),
            call_sign=telemetry.get("call_sign"),
            ship_type=telemetry.get("ship_type"),
            cached=False,
            position=VesselPosition(
                latitude=lat,
                longitude=lng,
                speed_knots=telemetry.get("speed_knots"),
                course_deg=telemetry.get("course_deg"),
                heading_deg=telemetry.get("heading_deg"),
                nav_status=telemetry.get("nav_status"),
                recorded_at=recorded_at,
            ),
            schedule=PortSchedule(
                voyage_destination=telemetry.get("voyage_destination"),
                last_port=None,
                next_port=telemetry.get("voyage_destination"),
                eta=telemetry.get("eta"),
            ),
            coverage=coverage,
            map_data=VesselMapData(
                provider="aisstream_terrestrial",
                points=points,
            ),
        )   