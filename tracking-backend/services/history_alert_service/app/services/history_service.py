from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import SearchHistory
from app.schemas.history import (
    ReferenceType,
    SearchHistoryItemResponse,
    SearchHistoryListResponse,
    SearchHistoryRecordRequest,
)


class HistoryService:
    """Manages deduplicated search history in PostgreSQL."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def record_search(self, payload: SearchHistoryRecordRequest) -> SearchHistoryItemResponse:
        """Insert a new search history entry or increment search_count and update timestamp."""
        now = datetime.now(timezone.utc)
        sealine_value = payload.sealine_code or ""

        stmt = (
            insert(SearchHistory)
            .values(
                tenant_id=payload.tenant_id,
                reference_number=payload.reference_number,
                reference_type=payload.reference_type,
                sealine_code=sealine_value,
                external_job_id=payload.external_job_id,
                last_status_summary=payload.last_status_summary,
                search_count=1,
                first_searched_at=now,
                last_searched_at=now,
            )
            .on_conflict_do_update(
                constraint="uq_search_history_dedup",
                set_={
                    "search_count": SearchHistory.search_count + 1,
                    "last_searched_at": now,
                    "external_job_id": func.coalesce(
                        payload.external_job_id, SearchHistory.external_job_id
                    ),
                    "last_status_summary": func.coalesce(
                        payload.last_status_summary, SearchHistory.last_status_summary
                    ),
                },
            )
            .returning(SearchHistory)
        )

        result = await self._session.execute(stmt)
        await self._session.commit()
        record = result.scalar_one()
        return self._to_response(record)

    async def list_history(
        self,
        tenant_id: str = "default",
        reference_type: ReferenceType | None = None,
        reference_number: str | None = None,
        limit: int = 50,
    ) -> SearchHistoryListResponse:
        """Retrieve deduplicated search history ordered by most recently searched."""
        conditions = [SearchHistory.tenant_id == tenant_id]
        if reference_type is not None:
            conditions.append(SearchHistory.reference_type == reference_type)
        if reference_number:
            conditions.append(
                SearchHistory.reference_number.ilike(f"%{reference_number.strip().upper()}%")
            )

        query = (
            select(SearchHistory)
            .where(*conditions)
            .order_by(SearchHistory.last_searched_at.desc())
            .limit(limit)
        )
        rows = (await self._session.execute(query)).scalars().all()

        count_query = select(func.count()).select_from(SearchHistory).where(*conditions)
        total = int((await self._session.execute(count_query)).scalar_one() or 0)

        return SearchHistoryListResponse(
            items=[self._to_response(row) for row in rows],
            total=total,
        )

    @staticmethod
    def _to_response(row: SearchHistory) -> SearchHistoryItemResponse:
        """Convert ORM row into API response schema."""
        return SearchHistoryItemResponse(
            id=row.id,
            tenant_id=row.tenant_id,
            reference_number=row.reference_number,
            reference_type=row.reference_type,  # type: ignore[arg-type]
            sealine_code=row.sealine_code or None,
            external_job_id=row.external_job_id,
            last_status_summary=row.last_status_summary,
            search_count=row.search_count,
            first_searched_at=row.first_searched_at,
            last_searched_at=row.last_searched_at,
        )