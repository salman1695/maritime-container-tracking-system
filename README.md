# Maritime & Container Tracking System

Microservice backend (FastAPI + `uv`) and frontend architecture for shipment (BL/MBL & container) tracking, deduplicated search history, and SafeCube webhook alerts.

## Active Services & Ports

- **API Gateway (`services/api_gateway`)**: `http://127.0.0.1:8000`
- **History & Alert Service (`services/history_alert_service`)**: `http://127.0.0.1:8005`
- **Shipment Service (`services/shipment_service`)**: SafeCube REST API integration
- **Audit & Health Service (`services/audit_health_service`)**: Health checks & audit logs
- **Vessel Service (`services/vessel_service`)**: Kept in repo for future use (currently deferred)
- **Local Infrastructure**: PostgreSQL (`:5432`) & Redis via Docker

## Current Phase Progress

- [x] **Phase 1**: Foundation, Docker PostgreSQL & Redis, `/health` endpoints, audit logs
- [x] **Phase 2**: Shipment Tracking (SafeCube REST API & 8-step timeline)
- [x] **Phase 4**: History & Alerts (`history_alert_service` + `api_gateway` proxy routes verified)
- [ ] **Phase 5**: Frontend Application (Shipments, History, Alerts)
- [ ] **Phase 6**: LogiTrack ERP Integration & Hardening

## Quick Run (Local)

### 1. Start History & Alert Service (`:8005`)
```powershell
cd services/history_alert_service
uv run uvicorn app.main:app --reload --host 127.0.0.1 --port 8005