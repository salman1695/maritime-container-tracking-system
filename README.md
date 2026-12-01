# Maritime & Container Tracking System (Admire Global Logistics ERP)

An enterprise microservice backend and Next.js ERP frontend for real-time **Bill of Lading (BL/MBL) & Container Tracking**, **8-step maritime journey visualization**, **interactive route mapping**, **deduplicated search history**, **SafeCube webhook alerts**, and **system audit logging**.

---

## Architecture & Active Services

| Component | Path | Port | Description |
| :--- | :--- | :--- | :--- |
| **Maritime ERP Frontend** | `tracking-frontend/` | `3000` | Next.js 15 + React 19 + Tailwind CSS ERP UI |
| **API Gateway** | `tracking-backend/services/api_gateway` | `8000` | FastAPI reverse proxy, CORS, unified `/api/v1/*` routes |
| **Audit & Health Service** | `tracking-backend/services/audit_health_service` | `8001` | PostgreSQL/Redis health, `/api/v1/system/health`, `/api/v1/audit-logs` |
| **Shipment Service** | `tracking-backend/services/shipment_service` | `8002` | SafeCube v2 API client, 8-step timeline mapper, Redis cache, audit emitter |
| **History & Alert Service** | `tracking-backend/services/history_alert_service` | `8005` | Deduplicated search ledger, SafeCube webhook alert engine, alerts feed |
| **Vessel Service** *(Deferred)* | `tracking-backend/services/vessel_service` | `8003` | Kept in repo for future AISStream terrestrial vessel tracking |
| **PostgreSQL 16** | `tracking-backend/docker-compose.yml` | `5432` | Primary relational database (`tracking_db`) |
| **Redis 7** | `tracking-backend/docker-compose.yml` | `6379` | Shipment lookup & alert caching |

---

## Tech Stack

- **Backend**: Python 3.12, FastAPI, `uv`, `httpx`, SQLAlchemy (`asyncpg`), Pydantic v2, Redis (`redis.asyncio`)
- **Frontend**: Next.js 15, React 19, TypeScript, Tailwind CSS, Leaflet + OpenStreetMap (route & ship position visualization)
- **External Integration**: SafeCube v2 Container Tracking API & Webhooks
- **Infrastructure**: Docker Compose (PostgreSQL 16 Alpine & Redis 7 Alpine)

---

## Key Features

- **Shipment & Container Tracking (`/shipments`)**:
  - Track by **BL/MBL or Container Number** (`tracking_number` required) with **optional Sealine** (`Auto-detect Sealine` default, auto-resets on new searches).
  - Visual route progress bar (`Origin` → `Destination`), `ETD` / `ETA`, `Vessel / Voyage`, and `Containers` summary.
  - **Event Timeline** with non-technical **Status** badges (`Completed`, `In Progress`, `Pending`) and step counters.
  - **Interactive Route Map Modal** (`View map`): Plots SafeCube origin, destination, waypoints, traveled/remaining route lines, and vessel position on OpenStreetMap without extra map API keys.
  - **Containers List**: Displays all containers under a BL/MBL with one-click individual container inspection.
- **Deduplicated Search History (`/history`)**:
  - Tracks unique references with `Hits` (`search_count`) and one-click re-tracking.
- **Alerts & Webhooks (`/alerts`)**:
  - Ingests SafeCube webhook updates, diffs milestone/ETA changes, and displays a filterable alerts table with `Mark Read`.
- **System Health & Audit Logs (`/health`)**:
  - Parallel health checks for PostgreSQL, Redis, and all microservices plus live audit logs from `shipment_service`.

---

## Prerequisites

- **Docker Desktop** (running)
- **Python 3.11+** & **`uv`** (`pip install uv` or official installer)
- **Node.js 20+** & **npm**
- **SafeCube API Key**

---

## Step-by-Step Installation & Local Run

### 1. Configure Environment Variables

**Backend (`tracking-backend/.env`):**
```powershell
cd tracking-backend
Copy-Item .env.example .env
```
Update `SAFECUBE_API_KEY` (and `SAFECUBE_WEBHOOK_SECRET` if using webhooks) inside `tracking-backend/.env`.

**Frontend (`tracking-frontend/.env.local`):**
```env
NEXT_PUBLIC_GATEWAY_URL=http://127.0.0.1:8000
```

### 2. Start PostgreSQL & Redis (Docker)

```powershell
cd tracking-backend
docker compose up -d
docker compose ps
```
Verify both `tracking_postgres` (`:5432`) and `tracking_redis` (`:6379`) show status `healthy`.

### 3. Start Backend Microservices (4 Terminals)

Run each service from its directory using `uv`:

**Terminal 1 — Audit & Health Service (`:8001`):**
```powershell
cd tracking-backend/services/audit_health_service
uv sync
uv run uvicorn app.main:app --host 127.0.0.1 --port 8001
```

**Terminal 2 — Shipment Service (`:8002`):**
```powershell
cd tracking-backend/services/shipment_service
uv sync
uv run uvicorn app.main:app --host 127.0.0.1 --port 8002
```

**Terminal 3 — History & Alert Service (`:8005`):**
```powershell
cd tracking-backend/services/history_alert_service
uv sync
uv run uvicorn app.main:app --host 127.0.0.1 --port 8005
```

**Terminal 4 — API Gateway (`:8000`):**
```powershell
cd tracking-backend/services/api_gateway
uv sync
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 4. Install, Build & Start Frontend (`:3000`)

```powershell
cd tracking-frontend
npm install
node "./node_modules/typescript/bin/tsc" --noEmit
node "./node_modules/next/dist/bin/next" build
node "./node_modules/next/dist/bin/next" start -p 3000
```
*(Calling `node ./node_modules/...` directly avoids Windows `cmd.exe` issues if the parent folder path contains `&`.)*

---

## Live URLs

- **Frontend ERP**: `http://localhost:3000`
  - `/shipments` — Shipment & Container Tracking
  - `/history` — Deduplicated Search History
  - `/alerts` — Alerts & Webhooks
  - `/health` — System Health & Audit Logs
- **API Gateway Swagger Docs**: `http://127.0.0.1:8000/docs`

---

## Gateway API Endpoints

| Method | Endpoint | Upstream Service |
| :--- | :--- | :--- |
| `GET` | `/health` | `api_gateway` |
| `POST` | `/api/v1/shipments/track?tracking_number=...&sealine=...&force_refresh=false` | `shipment_service` (`:8002`) |
| `GET` | `/api/v1/history` | `history_alert_service` (`:8005`) |
| `POST` | `/api/v1/history/record` | `history_alert_service` (`:8005`) |
| `GET` | `/api/v1/alerts` | `history_alert_service` (`:8005`) |
| `PATCH` | `/api/v1/alerts/{alert_id}/read` | `history_alert_service` (`:8005`) |
| `POST` | `/api/v1/webhooks/safecube` | `history_alert_service` (`:8005`) |
| `GET` | `/api/v1/system/health` | `audit_health_service` (`:8001`) |
| `GET` / `POST` | `/api/v1/audit-logs` | `audit_health_service` (`:8001`) |

---

## Project Phase Progress

- [x] **Phase 1**: Foundation, Docker PostgreSQL & Redis, `/health` endpoints, audit logs
- [x] **Phase 2**: Shipment Tracking (SafeCube REST API, 8-step timeline, Redis cache)
- [x] **Phase 4**: History & Alerts (`history_alert_service` + `api_gateway` proxy routes)
- [x] **Phase 5**: Maritime ERP Frontend (Shipments, Interactive Map, History, Alerts, System Health)
- [ ] **Phase 6**: LogiTrack ERP Integration & Hardening
