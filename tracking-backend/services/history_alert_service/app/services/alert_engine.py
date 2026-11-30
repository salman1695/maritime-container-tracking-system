from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import ShipmentAlert, ShipmentStateSnapshot
from app.schemas.webhook_alert import (
    AlertItemResponse,
    AlertListResponse,
    SafeCubeWebhookPayload,
    WebhookIngestResponse,
)
from app.services.cache_service import CacheService


class AlertEngine:
    """Compares incoming SafeCube webhook updates against stored state to generate alerts."""

    def __init__(self, session: AsyncSession, cache_service: CacheService | None = None) -> None:
        self._session = session
        self._cache = cache_service or CacheService()

    async def process_webhook(self, payload: SafeCubeWebhookPayload) -> WebhookIngestResponse:
        """Compare incoming milestone and ETA against latest snapshot, persist alerts, and update state."""
        now = datetime.now(timezone.utc)
        event_ts = payload.event_time or now
        sealine_key = payload.sealine_code or ""

        stmt = select(ShipmentStateSnapshot).where(
            ShipmentStateSnapshot.tenant_id == payload.tenant_id,
            ShipmentStateSnapshot.reference_number == payload.reference_number,
            ShipmentStateSnapshot.sealine_code == sealine_key,
        )
        snapshot = (await self._session.execute(stmt)).scalar_one_or_none()

        created_alerts: list[ShipmentAlert] = []

        if snapshot is None:
            snapshot = ShipmentStateSnapshot(
                tenant_id=payload.tenant_id,
                reference_number=payload.reference_number,
                reference_type=payload.reference_type,
                sealine_code=sealine_key,
                vessel_name=payload.vessel_name,
                origin_port=payload.origin_port,
                destination_port=payload.destination_port,
                current_milestone=payload.current_milestone,
                completed_steps_count=payload.completed_steps_count,
                eta=payload.eta,
                last_payload=payload.raw_event or payload.model_dump(mode="json"),
                updated_at=now,
            )
            self._session.add(snapshot)

            if payload.current_milestone:
                created_alerts.append(
                    ShipmentAlert(
                        tenant_id=payload.tenant_id,
                        reference_number=payload.reference_number,
                        reference_type=payload.reference_type,
                        alert_type="MILESTONE_UPDATE",
                        severity="INFO",
                        title=f"Milestone Recorded: {payload.current_milestone}",
                        message=(
                            f"Initial tracking milestone '{payload.current_milestone}' recorded "
                            f"for {payload.reference_number}."
                        ),
                        old_value=None,
                        new_value=payload.current_milestone,
                        event_time=event_ts,
                    )
                )
        else:
            # 1. Check milestone progression
            old_milestone = (snapshot.current_milestone or "").strip()
            new_milestone = (payload.current_milestone or "").strip()
            if new_milestone and new_milestone != old_milestone:
                created_alerts.append(
                    ShipmentAlert(
                        tenant_id=payload.tenant_id,
                        reference_number=payload.reference_number,
                        reference_type=payload.reference_type,
                        alert_type="MILESTONE_UPDATE",
                        severity="INFO",
                        title=f"Milestone Updated: {new_milestone}",
                        message=(
                            f"Shipment {payload.reference_number} progressed from "
                            f"'{old_milestone or 'N/A'}' to '{new_milestone}'."
                        ),
                        old_value=old_milestone or None,
                        new_value=new_milestone,
                        event_time=event_ts,
                    )
                )

            # 2. Check ETA change
            old_eta = snapshot.eta
            new_eta = payload.eta
            if new_eta is not None and old_eta != new_eta:
                old_eta_str = old_eta.isoformat() if old_eta else "Not set"
                new_eta_str = new_eta.isoformat()
                severity = "WARNING" if (old_eta is not None and new_eta > old_eta) else "INFO"
                created_alerts.append(
                    ShipmentAlert(
                        tenant_id=payload.tenant_id,
                        reference_number=payload.reference_number,
                        reference_type=payload.reference_type,
                        alert_type="ETA_CHANGED",
                        severity=severity,
                        title=f"ETA Updated for {payload.reference_number}",
                        message=(
                            f"Estimated arrival for {payload.reference_number} changed from "
                            f"{old_eta_str} to {new_eta_str}."
                        ),
                        old_value=old_eta.isoformat() if old_eta else None,
                        new_value=new_eta_str,
                        event_time=event_ts,
                    )
                )

            # 3. Check assigned vessel change
            old_vessel = (snapshot.vessel_name or "").strip()
            new_vessel = (payload.vessel_name or "").strip()
            if new_vessel and old_vessel and new_vessel.upper() != old_vessel.upper():
                created_alerts.append(
                    ShipmentAlert(
                        tenant_id=payload.tenant_id,
                        reference_number=payload.reference_number,
                        reference_type=payload.reference_type,
                        alert_type="VESSEL_UPDATED",
                        severity="INFO",
                        title=f"Vessel Changed: {new_vessel}",
                        message=(
                            f"Assigned vessel for {payload.reference_number} changed from "
                            f"'{old_vessel}' to '{new_vessel}'."
                        ),
                        old_value=old_vessel,
                        new_value=new_vessel,
                        event_time=event_ts,
                    )
                )

            # Update snapshot state
            if payload.vessel_name:
                snapshot.vessel_name = payload.vessel_name
            if payload.origin_port:
                snapshot.origin_port = payload.origin_port
            if payload.destination_port:
                snapshot.destination_port = payload.destination_port
            if new_milestone:
                snapshot.current_milestone = new_milestone
            snapshot.completed_steps_count = max(
                snapshot.completed_steps_count, payload.completed_steps_count
            )
            if payload.eta is not None:
                snapshot.eta = payload.eta
            snapshot.last_payload = payload.raw_event or payload.model_dump(mode="json")
            snapshot.updated_at = now

        for alert in created_alerts:
            self._session.add(alert)

        await self._session.commit()
        for alert in created_alerts:
            await self._session.refresh(alert)

        await self._cache.invalidate_shipment_cache(payload.reference_number)

        alert_responses = [self._to_alert_response(a) for a in created_alerts]
        return WebhookIngestResponse(
            status="processed",
            reference_number=payload.reference_number,
            alerts_generated=len(alert_responses),
            alerts=alert_responses,
        )

    async def list_alerts(
        self,
        tenant_id: str = "default",
        reference_number: str | None = None,
        unread_only: bool = False,
        limit: int = 50,
    ) -> AlertListResponse:
        """Fetch alerts feed ordered by newest first."""
        conditions = [ShipmentAlert.tenant_id == tenant_id]
        if reference_number:
            conditions.append(
                ShipmentAlert.reference_number.ilike(f"%{reference_number.strip().upper()}%")
            )
        if unread_only:
            conditions.append(ShipmentAlert.is_read.is_(False))

        rows = (
            (
                await self._session.execute(
                    select(ShipmentAlert)
                    .where(*conditions)
                    .order_by(desc(ShipmentAlert.created_at))
                    .limit(limit)
                )
            )
            .scalars()
            .all()
        )

        total = int(
            (
                await self._session.execute(
                    select(func.count()).select_from(ShipmentAlert).where(*conditions)
                )
            ).scalar_one()
            or 0
        )

        unread_count = int(
            (
                await self._session.execute(
                    select(func.count())
                    .select_from(ShipmentAlert)
                    .where(
                        ShipmentAlert.tenant_id == tenant_id,
                        ShipmentAlert.is_read.is_(False),
                    )
                )
            ).scalar_one()
            or 0
        )

        items = [self._to_alert_response(row) for row in rows]
        if not reference_number and not unread_only:
            await self._cache.set_recent_alerts(
                tenant_id, [item.model_dump(mode="json") for item in items]
            )

        return AlertListResponse(
            items=items,
            total=total,
            unread_count=unread_count,
        )

    async def mark_as_read(self, alert_id: str) -> AlertItemResponse | None:
        """Mark a specific alert as read."""
        import uuid

        try:
            parsed_id = uuid.UUID(alert_id)
        except ValueError:
            return None

        alert = (
            await self._session.execute(
                select(ShipmentAlert).where(ShipmentAlert.id == parsed_id)
            )
        ).scalar_one_or_none()
        if alert is None:
            return None

        alert.is_read = True
        await self._session.commit()
        await self._session.refresh(alert)
        return self._to_alert_response(alert)

    @staticmethod
    def _to_alert_response(row: ShipmentAlert) -> AlertItemResponse:
        """Convert ShipmentAlert ORM row into response schema."""
        return AlertItemResponse(
            id=row.id,
            tenant_id=row.tenant_id,
            reference_number=row.reference_number,
            reference_type=row.reference_type,  # type: ignore[arg-type]
            alert_type=row.alert_type,  # type: ignore[arg-type]
            severity=row.severity,  # type: ignore[arg-type]
            title=row.title,
            message=row.message,
            old_value=row.old_value,
            new_value=row.new_value,
            is_read=row.is_read,
            event_time=row.event_time,
            created_at=row.created_at,
        )