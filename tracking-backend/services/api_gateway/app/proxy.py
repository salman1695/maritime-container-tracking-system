from __future__ import annotations

import httpx
from fastapi import HTTPException, Request, Response, status

_HOP_BY_HOP_REQUEST_HEADERS = {"host", "content-length"}
_HOP_BY_HOP_RESPONSE_HEADERS = {
    "content-encoding",
    "content-length",
    "transfer-encoding",
    "connection",
}


async def proxy_request(
    request: Request,
    base_url: str,
    path: str,
    service_name: str,
    timeout: float = 15.0,
) -> Response:
    """Forward an incoming FastAPI request to an upstream microservice."""
    url = f"{base_url.rstrip('/')}{path}"
    headers = {
        key: value
        for key, value in request.headers.items()
        if key.lower() not in _HOP_BY_HOP_REQUEST_HEADERS
    }
    body = await request.body()

    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            upstream = await client.request(
                method=request.method,
                url=url,
                params=request.query_params,
                headers=headers,
                content=body if body else None,
            )
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"{service_name} unreachable: {exc}",
        ) from exc

    resp_headers = {
        key: value
        for key, value in upstream.headers.items()
        if key.lower() not in _HOP_BY_HOP_RESPONSE_HEADERS
    }
    return Response(
        content=upstream.content,
        status_code=upstream.status_code,
        headers=resp_headers,
        media_type=upstream.headers.get("content-type"),
    )
