from __future__ import annotations

import json
from pathlib import Path
import sys
import time

import httpx
import redis.asyncio as aioredis
from fastapi import FastAPI, HTTPException, Query

BACKEND_ROOT = Path(__file__).resolve().parents[3]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.config import get_settings  # noqa: E402
from app.schemas import ShipmentTrackResponse  # noqa: E402
from app.services.safecube_client import SafeCubeClient, _clean_sealine  # noqa: E402
from shared.audit_client import send_audit_log  # noqa: E402
from shared.constants import build_health_payload  # noqa: E402

settings = get_settings()
app = FastAPI(title="Shipment Tracking Service", version="0.1.0")


@app.get("/health")
async def health_check() -> dict:
    """Return health status for shipment_service."""
    return build_health_payload(
        service_name=settings.service_name,
        app_env=settings.app_env,
        dependencies={},
    )


@app.post("/api/v1/shipments/track", response_model=ShipmentTrackResponse)
async def track_shipment(
    tracking_number: str = Query(
        ...,
        min_length=4,
        max_length=64,
        description="BL/MBL or Container Number (required)",
    ),
    sealine: str | None = Query(
        default=None,
        max_length=64,
        description="Optional carrier SCAC code (leave empty for auto-detect)",
    ),
    force_refresh: bool = Query(default=False),
) -> ShipmentTrackResponse:
    """Track a shipment by BL/MBL or container number with best-effort Redis caching."""
    started_at = time.perf_counter()
    cleaned_sealine = _clean_sealine(sealine)
    ref_clean = tracking_number.strip().upper()
    if len(ref_clean) < 4:
        raise HTTPException(
            status_code=422,
            detail="tracking_number must be at least 4 characters.",
        )
    sealine_clean = cleaned_sealine or "AUTO"
    cache_key = f"shipment:{ref_clean}:{sealine_clean}"

    redis_client = aioredis.from_url(
        settings.redis_url,
        decode_responses=True,
        socket_connect_timeout=1.5,
        socket_timeout=1.5,
    )

    try:
        # Read from Redis cache when available and not bypassed
        if not force_refresh:
            try:
                cached_raw = await redis_client.get(cache_key)
                if cached_raw:
                    cached_data = json.loads(cached_raw)
                    cached_data["cached"] = True
                    resp = ShipmentTrackResponse.model_validate(cached_data)
                    latency_ms = int((time.perf_counter() - started_at) * 1000)
                    await send_audit_log(
                        audit_service_url=settings.audit_service_url,
                        service_name=settings.service_name,
                        action="track_shipment_cache_hit",
                        reference_value=ref_clean,
                        status_code=200,
                        latency_ms=latency_ms,
                        details=f"sealine={sealine_clean}",
                    )
                    return resp
            except Exception:
                # Fall back to live SafeCube lookup if Redis is unreachable or timed out
                pass

        client = SafeCubeClient(
            base_url=settings.safecube_base_url,
            api_key=settings.safecube_api_key,
        )
        shipment = await client.fetch_shipment(
            tracking_number=ref_clean,
            sealine=cleaned_sealine,
        )

        # Best-effort cache write; never fail the tracking response if Redis is down
        try:
            await redis_client.setex(
                cache_key,
                settings.cache_ttl_seconds,
                shipment.model_dump_json(),
            )
        except Exception:
            pass

        latency_ms = int((time.perf_counter() - started_at) * 1000)
        await send_audit_log(
            audit_service_url=settings.audit_service_url,
            service_name=settings.service_name,
            action="track_shipment_live",
            reference_value=ref_clean,
            status_code=200,
            latency_ms=latency_ms,
            details=f"sealine={shipment.sealine or sealine_clean}; containers={shipment.container_count}",
        )
        return shipment
    except httpx.HTTPStatusError as exc:
        latency_ms = int((time.perf_counter() - started_at) * 1000)
        await send_audit_log(
            audit_service_url=settings.audit_service_url,
            service_name=settings.service_name,
            action="track_shipment_error",
            reference_value=ref_clean,
            status_code=exc.response.status_code,
            latency_ms=latency_ms,
            details=f"SafeCube {exc.response.status_code}",
        )
        raise HTTPException(
            status_code=exc.response.status_code,
            detail=f"SafeCube API error: {exc.response.text}",
        ) from exc
    except httpx.RequestError as exc:
        latency_ms = int((time.perf_counter() - started_at) * 1000)
        await send_audit_log(
            audit_service_url=settings.audit_service_url,
            service_name=settings.service_name,
            action="track_shipment_unreachable",
            reference_value=ref_clean,
            status_code=502,
            latency_ms=latency_ms,
            details=str(exc),
        )
        raise HTTPException(
            status_code=502,
            detail=f"Unable to reach SafeCube API: {exc}",
        ) from exc
    finally:
        try:
            await redis_client.aclose()
        except Exception:
            pass