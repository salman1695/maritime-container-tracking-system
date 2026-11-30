from __future__ import annotations

import hashlib
import hmac

from fastapi import Header, HTTPException, Request, status

from app.core.config import get_settings


async def verify_safecube_webhook(
    request: Request,
    x_safecube_signature: str | None = Header(default=None, alias="X-SafeCube-Signature"),
    x_webhook_token: str | None = Header(default=None, alias="X-Webhook-Token"),
) -> None:
    """Verify SafeCube webhook HMAC signature or shared token when configured."""
    settings = get_settings()
    secret = settings.safecube_webhook_secret.strip()
    if not secret:
        # Allow local/dev testing when no webhook secret is configured.
        return

    raw_body = await request.body()
    expected_hmac = hmac.new(
        secret.encode("utf-8"),
        raw_body,
        hashlib.sha256,
    ).hexdigest()

    provided_sig = (x_safecube_signature or "").removeprefix("sha256=").strip()
    valid_sig = bool(provided_sig) and hmac.compare_digest(expected_hmac, provided_sig)
    valid_token = bool(x_webhook_token) and hmac.compare_digest(secret, x_webhook_token.strip())

    if not (valid_sig or valid_token):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid SafeCube webhook signature or token",
        )