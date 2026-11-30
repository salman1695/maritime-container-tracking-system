# app/api/v1/router.py
from __future__ import annotations

from fastapi import APIRouter

from app.api.v1.endpoints import alerts, health, history, webhooks

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(history.router)
api_router.include_router(alerts.router)
api_router.include_router(webhooks.router)