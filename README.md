# Import Clearance Tracker

FastAPI + SQLAlchemy 2 (async) backend and a React + TypeScript + Tailwind frontend that reproduces the
Pivot Shipping spreadsheet tracker: automatic statuses, the alert/risk engine, the Action Board, Dashboard,
POD PDFs and the scheduled jobs. Sample data and rules were taken from the template workbook you supplied.

## Run it

```bash
# backend
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env              # local SQLite settings only
python -m app.seed --reset        # lists + JOP-001..004 (+ archived JOP-000) + 2 AWBs
uvicorn app.main:app --reload     # API http://localhost:8000   Swagger /docs

# frontend (dev server on :5173, proxies /api to :8000)
cd ../frontend && npm install && npm run dev
# production: `npm run build` -> FastAPI serves frontend/dist (/sea /air /action-board /dashboard)

# tests
cd backend && pytest
```
## Render deployment

Do not upload `backend/.env.example` to Render; it configures local SQLite. Set the values from
`backend/.env.render.example` in the Render service Environment settings. For Supabase on Render,
use the Session Pooler connection details from Supabase's Connect dialog (IPv4-compatible), and
set `DATABASE_URL` to the `postgresql+asyncpg://` form.

Build command:

```bash
cd frontend && npm ci && npm run build && cd ../backend && pip install -r requirements.txt
```

Start command:

```bash
cd backend && alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT
```

## Layout
```
backend/app/
  models.py                  consignees, lookup_lists, awb_prefixes, alert_settings, sea_shipments, sea_containers, air_shipments, notification_log
  schemas.py                 Pydantic v2 models (container + AWB regex validation)
  services/status_engine.py  STATUS (auto) priority chain, FASAH display rule, clearance stages
  services/alert_engine.py   Alert (auto): ordered alerts + red/amber severity
  services/shipments.py      write rules: 409 duplicates, Bayan->date, add containers, arrange, archive
  services/board.py          banner, Action Board, Dashboard aggregations
  services/pod_pdf.py        ReportLab Waybill / POD
  services/fasah.py          pluggable manifest lookup (mock + HTTP stub)
  services/notifier.py       "BL // ETA // Consignee – NO BAYAN" alerts (SMTP optional, always logged)
  routers/ (lookups, sea, air, board)   scheduler.py   main.py   seed.py   seed_data.py
backend/tests/               engine unit tests + API tests asserting the template's sample results
frontend/src/components/     ActionBoard SeaTracker AirTracker Dashboard Lists ClosedJobs (Sea/Air) + AlertBanner EditCell Modal Clock
```

## Behaviour worth knowing
* Statuses/alerts are computed on read from stored fields using the template's own formulas (same order, wording, "(+N more)").
  Thresholds live in `alert_settings`.
* FASAH status is stored as typed; the grid *displays* "D/O Not Linked" while D/O Collected is empty.
* Entering a Bayan No. sets Bayan Issued Date = today (editable). Pullout date -> POD PDF. Duplicate BL/AWB ->
  `409 {code:"duplicate", existing_id}`; the UI toasts and scrolls to / flashes the original row.
* Add Containers validates format, blocks duplicates (against all open BLs), fills `TBA` first, re-folds the BL.
* Jobs (Asia/Riyadh): 06:00 arrange + archive (7 days after last empty return / delivery); 09:30 and 14:30 Bayan alerts.
  `BAYAN_ALERT_DAYS=sun,mon,tue,wed,thu` limits them to the KSA work week.
* Check Manifests on FASAH uses `MockFasahClient`; implement `HttpFasahClient.lookup` for the real gateway.

## Where I followed the template over the written spec
* Air statuses/alerts, funnel-stage rules and Action Board KPI cards come from the workbook formulas (the spec only describes Sea).
* Air "storage risk" fires on MORE than 3 days at the airport (the formula), although the card text says "3+".
* Closed jobs raise no alerts; alert/stage logic uses the stored FASAH status, not the "D/O Not Linked" display value.
* "Docs with broker - Bayan pending" is red; "Manifested - ready for Bayan" is amber.

## Not included (in the workbook, outside the brief)
Salesman phone pages + App Users login, daily Drive backup, authentication.
