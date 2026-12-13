# RouteIQ — AI-Powered Road Intelligence & Safety Navigation Platform

**Tagline:** *Know the road before you ride.*  
**Team:** C#Coda (Vanlallawmsanga,Mrinal Kumar, Deborah Lalnuntluangi, Ruth Vanlalruati)

RouteIQ helps commuters identify dangerous road conditions (potholes, unmarked speed breakers, waterlogging, damaged road surfaces, and illustrative accident-prone zones) before reaching them, while enabling NGOs and volunteers to verify, assign, track, and resolve repairs.

---

## Key Capabilities

### 1. Commuter Mode (`/map`, `/report`, `/ai-detect`, `/hazards/:id`)
- **Interactive Dark Navigation Map (Leaflet + OpenStreetMap):** Displays user GPS location, distinct category markers, red/orange risk corridor segments, accident-prone zones, and an interactive legend.
- **Hazard-Aware Route Comparison (OSRM):** Compares primary and alternative OpenStreetMap/OSRM routes by distance, static travel duration, and count of known hazards along each corridor (with deterministic offline corridor fallback if public OSRM is unreachable).
- **Hands-Free Voice Warnings:** Configurable browser `SpeechSynthesis` warnings (`"Warning. Pothole reported ahead."`, `"Caution. Speed breaker ahead."`, `"Caution. Multiple road hazards reported ahead."`) with session deduplication so alerts never repeat for the same hazard.
- **Explainable Road Risk Engine (0–100):** Combines severity, confirmation frequency, verification strength, recency decay (`30-day` half-life), and road exposure weight. Clearly states it is **not** an accident probability and never marks unmonitored roads as guaranteed safe.
- **Safety-First Reporting:** Includes explicit safety reminder never to capture photos while driving or riding.

### 2. Volunteer, NGO & Admin Modes (`/volunteer`, `/ngo`, `/admin`)
- **8-Stage Maintenance Lifecycle:**  
  `NEW_REPORT` → `AI_ANALYSED` → `PENDING_VERIFICATION` → `VERIFIED` → `INSPECTION_ASSIGNED` → `REPAIR_IN_PROGRESS` → `REPAIR_EVIDENCE_SUBMITTED` → `RESOLVED` (plus `REJECTED` / `DUPLICATE` triage).
- **NGO Coordinator Analytics:** KPI cards, Recharts category/severity breakdowns, hotspot map, report verification actions, and volunteer crew assignment.
- **Volunteer Field Portal:** View assigned inspections, transition to in-progress, and upload repair completion evidence.
- **Admin Console:** Manage user roles, trigger OpenStreetMap Overpass API ingestion (`traffic_calming` & rough `surface` tags), and inspect system/AI status.

### 3. Modular AI Hazard Detection (`backend/app/services/ai_detector.py`)
- Uses `ultralytics` YOLOv8 + OpenCV (`cv2`) when `YOLO_MODEL_PATH` points to pothole-trained `.pt` weights.
- When custom pothole weights are absent, runs OpenCV road-surface contour/roughness heuristics and returns a clearly labelled **simulated fallback** (`is_simulated=True`) so the workflow remains transparent and functional.

---

## Project Structure

```text
├── backend/
│   ├── alembic/                 # Database migrations
│   ├── app/
│   │   ├── main.py              # FastAPI entrypoint & lifespan seeding
│   │   ├── config.py            # Environment settings
│   │   ├── database.py          # SQLAlchemy engine & session
│   │   ├── models.py            # Relational schema (Users, HazardReports, Assignments, etc.)
│   │   ├── schemas.py           # Pydantic v2 contracts
│   │   ├── security.py          # Bcrypt + JWT + RBAC guards
│   │   ├── seed.py              # Bengaluru DEMO seed dataset
│   │   ├── routers/             # auth, hazards, routes, ai, osm, accident_zones, ngo, admin
│   │   └── services/            # ai_detector, risk_engine, osm_service, routing_service, workflow
│   ├── tests/                   # Pytest unit & integration tests
│   ├── scripts/                 # Browserless Playwright example
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── api/client.ts        # Typed REST client
│   │   ├── components/          # Layout, RouteMap, HazardCard
│   │   ├── context/AuthContext.tsx
│   │   ├── pages/               # All 10 application views
│   │   └── utils/               # Voice alerts & Leaflet icon styles
│   └── package.json
├── docker-compose.yml           # PostgreSQL 16 + Backend stack
└── .env.example
```

---

## Local Setup & Run Instructions

### Prerequisites
- Python 3.11+
- Node.js 20+ & npm
- Optional: PostgreSQL 16 (via Docker or local install; defaults to local SQLite `routeiq.db` for zero-config MVP dev)

### 1. Backend Setup
```bash
cd backend
cp .env.example .env
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```
API docs (Swagger/OpenAPI) are available at `http://localhost:8000/docs`.

### 2. Frontend Setup
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```
Open `http://localhost:5173`.

### 3. Browserless Managed Browsers (Optional)
One browser workflow, the Browserless example, runs on a Browserless managed Chromium instead of a local browser. It uses Playwright over the Chrome DevTools Protocol and reads its token from `BROWSERLESS_TOKEN`.

1. Create a token at `https://browserless.io/account/`.
2. Add `BROWSERLESS_TOKEN=<your token>` to `backend/.env`. Do not commit this file.
3. From `backend/`, run:
```bash
python scripts/browserless_example.py
```

The example prints the title of `https://example.com/` from the remote browser. The connection URL is `<BROWSERLESS_BASE_URL>/chromium/playwright?token=...`; `BROWSERLESS_BASE_URL` defaults to `wss://production-sfo.browserless.io`, and `production-lon` or `production-ams` work for Europe. Playwright's native protocol needs your local Playwright version to match the Browserless server, so keep `playwright` in `requirements.txt` current. The URL builder and `browserless_page()` live in `backend/app/services/browserless.py`, so other Playwright workflows can reuse them.
### Demo Mode Credentials (Pre-Seeded in Bengaluru)
Use the 1-click Demo Switcher at `/auth` or sign in manually (password for all demo accounts: `RouteIQ@123`):
- **Commuter:** `commuter@routeiq.demo`
- **Volunteer:** `volunteer@routeiq.demo`
- **NGO Coordinator:** `ngo@routeiq.demo`
- **Administrator:** `admin@routeiq.demo`

---

## Testing

### Backend Unit & API Workflow Tests
```bash
cd backend
pytest -v
```
Covers the Road Risk Scoring Engine, auth/RBAC enforcement, AI image analysis & upload validation, confirmation deduplication, route calculation, NGO analytics, and full 8-stage repair lifecycle.

### Frontend TypeScript & Production Build
```bash
cd frontend
npm run build
```

---

## API Overview

| Method | Endpoint | Description | Auth / Role |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Service health & demo mode status | Public |
| `POST` | `/api/auth/register` | Register commuter/volunteer account | Public |
| `POST` | `/api/auth/login` | Issue JWT access token | Public |
| `GET` | `/api/hazards` | List hazards with optional filters | Public |
| `GET` | `/api/hazards/{id}` | Full hazard detail + risk breakdown | Public |
| `POST` | `/api/hazards` | Submit new hazard report | Authenticated |
| `POST` | `/api/hazards/{id}/confirm` | Confirm hazard still present | Authenticated |
| `POST` | `/api/hazards/{id}/verify` | Approve / Reject / Duplicate | `NGO_COORDINATOR`, `ADMIN` |
| `POST` | `/api/hazards/{id}/assign` | Assign verified hazard to volunteer | `NGO_COORDINATOR`, `ADMIN` |
| `POST` | `/api/hazards/{id}/transition` | Advance lifecycle status | Role-scoped |
| `POST` | `/api/hazards/{id}/evidence` | Submit repair evidence & notes | `VOLUNTEER`, `NGO_COORDINATOR`, `ADMIN` |
| `POST` | `/api/routes/calculate` | OSRM routes + hazard matching | Public |
| `POST` | `/api/ai/detect` | YOLO/OpenCV road image analysis | Public |
| `POST` | `/api/osm/ingest` | Import Bengaluru OSM tags | `NGO_COORDINATOR`, `ADMIN` |
| `GET` | `/api/accident-zones` | List accident-prone zones | Public |
| `GET` | `/api/ngo/analytics` | Dashboard KPIs & chart series | `VOLUNTEER`+ |

---

## Deployment

### Option A: Single-Service Render Deployment (No Docker, No Vercel Needed)
FastAPI automatically serves the built React PWA from `frontend/dist` alongside `/api/*` and `/uploads/*` on one HTTPS URL, which is ideal for phone testing (HTTPS is required for mobile GPS and PWA install).

1. Connect `https://github.com/Finey10/RouteIQ` to Render as a **Blueprint** (`render.yaml`) or a single **Web Service** (`Python 3` runtime, root directory `.`):
   - **Build Command:**
     ```bash
     cd frontend && npm ci && npm run build && cd ../backend && pip install -r requirements-render.txt
     ```
   - **Start Command:**
     ```bash
     cd backend && alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT
     ```
2. Set environment variables on Render:
   - `JWT_SECRET_KEY`: random secret string
   - `DEMO_MODE`: `true`
   - `DATABASE_URL`: optional Render PostgreSQL / Supabase connection string (defaults to SQLite for quick hackathon demos; note Render free-tier disk resets on redeploy unless external PostgreSQL is attached)
3. Once deployed, open `https://<your-app>.onrender.com/map` on any phone (or add it to your home screen as a PWA).

### Option B: Separate Vercel (Frontend) + Render/Docker (Backend)
1. **Database:** Provision PostgreSQL (e.g. Supabase or Render Managed PostgreSQL), set `DATABASE_URL=postgresql+psycopg2://...`, and run `alembic upgrade head`.
2. **Backend (Render / Docker):** Deploy `backend/` using `backend/Dockerfile` or `alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT`. Set `JWT_SECRET_KEY`, `DATABASE_URL`, `CORS_ORIGINS` (your Vercel URL), and optional `YOLO_MODEL_PATH`.
3. **Frontend (Vercel):** Deploy `frontend/` (`npm run build`, output `dist`, SPA rewrites in `frontend/vercel.json`) with `VITE_API_BASE_URL=https://<your-render-backend>/api`.
