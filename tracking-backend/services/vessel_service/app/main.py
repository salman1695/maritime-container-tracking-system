from __future__ import annotations

import json
import logging
import time
from typing import Any

from fastapi import FastAPI, HTTPException, Query
import redis.asyncio as aioredis

from app.config import get_settings
from app.schemas import VesselTrackRequest, VesselTrackResponse
from app.services.aisstream_client import AISStreamClient, resolve_search_type
from shared.audit_client import send_audit_log
from shared.constants import TerrestrialCoverageStatus, build_health_payload

logger = logging.getLogger(__name__)
settings = get_settings()

app = FastAPI(
    title="Vessel Tracking Service",
    version="0.1.0",
    description="Single-vessel terrestrial AIS tracking microservice via AISStream.",
)


def _build_cache_key(query: str, search_type: str) -> str:
    """Build a deterministic Redis cache key for vessel lookups."""
    normalized_q = " ".join(query.strip().upper().split())
    resolved_t = resolve_search_type(normalized_q, search_type)
    return f"vessel:v1:{resolved_t}:{normalized_q}"


async def _get_redis_client() -> aioredis.Redis | None:
    """Create a Redis async client safely; return None if unavailable."""
    if not settings.redis_url:
        return None
    try:
        client = aioredis.from_url(settings.redis_url, decode_responses=True)
        await client.ping()
        return client
    except Exception as exc:
        logger.warning("Redis unavailable for vessel_service: %s", exc)
        return None


async def _emit_audit(
    action: str,
    reference_value: str,
    status_code: int,
    latency_ms: int,
    details: str,
) -> None:
    """Send non-blocking audit log entry via shared.audit_client."""
    await send_audit_log(
        audit_service_url=settings.audit_service_url,
        service_name=settings.service_name,
        action=action,
        reference_value=reference_value,
        status_code=status_code,
        latency_ms=latency_ms,
        details=details,
    )


@app.get("/health")
async def health() -> dict[str, Any]:
    """Return standard health status for vessel_service."""
    redis_client = await _get_redis_client()
    redis_state = "up"
    if redis_client is None:
        redis_state = "down"
    else:
        try:
            await redis_client.aclose()
        except Exception:
            pass

    return build_health_payload(
        service_name=settings.service_name,
        app_env=settings.environment,
        dependencies={"redis": redis_state},
    )


@app.post("/api/v1/vessels/track", response_model=VesselTrackResponse)
async def track_vessel(
    payload: VesselTrackRequest,
    force_refresh: bool = Query(default=False),
) -> VesselTrackResponse:
    """Track a single vessel by name, IMO, or MMSI using AISStream terrestrial data."""
    started_at = time.perf_counter()
    query_clean = " ".join(payload.query.strip().split())
    if not query_clean:
        raise HTTPException(status_code=400, detail="Vessel query must not be empty.")

    cache_key = _build_cache_key(query_clean, payload.search_type)
    redis_client = await _get_redis_client()

    try:
        if redis_client is not None and not force_refresh:
            cached_raw = await redis_client.get(cache_key)
            if cached_raw:
                cached_dict = json.loads(cached_raw)
                cached_dict["cached"] = True
                response = VesselTrackResponse.model_validate(cached_dict)
                elapsed_ms = int((time.perf_counter() - started_at) * 1000)
                await _emit_audit(
                    action="vessel_track",
                    reference_value=query_clean,
                    status_code=200,
                    latency_ms=elapsed_ms,
                    details=f"cache_hit=true coverage={response.coverage.status_code}",
                )
                return response

        ais_client = AISStreamClient(
            api_key=settings.aisstream_api_key,
            ws_url=settings.aisstream_ws_url,
            listen_timeout_seconds=settings.ais_listen_timeout_seconds,
        )
        response = await ais_client.track_vessel(
            query=query_clean,
            search_type=payload.search_type,
        )
        response.cached = False

        if redis_client is not None:
            try:
                await redis_client.setex(
                    cache_key,
                    settings.vessel_cache_ttl_seconds,
                    response.model_dump_json(),
                )
            except Exception as exc:
                logger.warning("Failed to cache vessel response in Redis: %s", exc)

        elapsed_ms = int((time.perf_counter() - started_at) * 1000)
        cov_label = (
            TerrestrialCoverageStatus.IN_RANGE
            if response.coverage.in_terrestrial_range
            else TerrestrialCoverageStatus.OUT_OF_RANGE
        )
        await _emit_audit(
            action="vessel_track",
            reference_value=query_clean,
            status_code=200,
            latency_ms=elapsed_ms,
            details=f"cache_hit=false type={response.resolved_search_type} coverage={cov_label}",
        )
        return response

    except HTTPException:
        raise
    except Exception as exc:
        elapsed_ms = int((time.perf_counter() - started_at) * 1000)
        await _emit_audit(
            action="vessel_track",
            reference_value=query_clean,
            status_code=502,
            latency_ms=elapsed_ms,
            details=f"error={exc}",
        )
        raise HTTPException(
            status_code=502,
            detail=f"Failed to query vessel telemetry: {exc}",
        ) from exc
    finally:
        if redis_client is not None:
            try:
                await redis_client.aclose()
            except Exception:
                pass