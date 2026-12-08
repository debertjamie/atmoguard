# AtmoGuard

AtmoGuard tells people in Indonesia whether the air in their city is safe right now, when it is safe to go outside today, and whether smoke from forest and land fires may be heading their way. It is built for everyone, especially pregnant women, children, the elderly and people with respiratory conditions.

**Live app:** <https://atmoguard.debertjamie.com>

## Features

- **Current air quality** for the nearest city or a chosen city, in US AQI and ISPU, with pollutant details and 7-day history
- **72-hour forecast** per city
- **Daily plan:** whether this morning's run, the school run and opening the windows fall in safe hours
- **Smoke map:** NASA FIRMS hotspots near the city, their direction, and whether today's wind carries smoke toward the city. Only large groups (5+ hotspots and 50+ MW of fire power) raise a warning
- **Alerts via Web Push**, also when the app is closed:
  - when the city reaches the user's threshold
  - early warning when the ML model projects the threshold will be reached within 3 hours
  - morning summary at 07:00 WIB and a weekly report every Monday
  - family mode: alerts for the cities of family members who live elsewhere
- **Symptom check-ins** stored with the city's 24-hour PM2.5 average, counted in the weekly report
- **Citizen haze reports**, published after an admin reviews them
- **Clean air places** near the user, managed by admins
- **School status page** (public, no login) that tells teachers and parents whether outdoor activities are fine today, with a WhatsApp share link
- **Personal data controls:** export all data or delete the account (UU PDP)
- Works offline with the last loaded data

## Tech Stack

![Next.js](https://img.shields.io/badge/Next.js-16.5-black?style=for-the-badge&logo=next.js)
![React](https://img.shields.io/badge/React-19-blue?style=for-the-badge&logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-7.0-blue?style=for-the-badge&logo=typescript)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-38BDF8?style=for-the-badge&logo=tailwindcss)
![Express](https://img.shields.io/badge/Express-5.3-green?style=for-the-badge&logo=express)
![Python](https://img.shields.io/badge/Python-3.13-blue?style=for-the-badge&logo=python)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688?style=for-the-badge&logo=fastapi)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-blue?style=for-the-badge&logo=postgresql)
![Azure](https://img.shields.io/badge/Azure-Container_Apps-0078D4?style=for-the-badge&logo=microsoftazure)

## Architecture

```text
Browser (Next.js PWA) ──> API (Express) ──> Supabase (PostgreSQL + PostGIS)
                              │
                              ├──> ML service (FastAPI, internal only)
                              ├──> Open-Meteo (air quality, forecast, wind)
                              └──> NASA FIRMS (fire hotspots)

GitHub Actions, triggered every hour by cron-job.org:
  ingest air data ─> ingest FIRMS hotspots ─> send Web Push alerts
```

Everything runs on Azure Container Apps (Indonesia Central). Sign-in uses Clerk

| Part | Folder | Stack |
|---|---|---|
| Web app | `apps/frontend` | Next.js 16, React 19, Tailwind CSS 4, Leaflet, Clerk |
| API | `apps/backend` | Express 5, TypeScript, supabase-js, web-push |
| ML service | `apps/ml` | Python 3.13, FastAPI, scikit-learn |
| Shared contract | `packages/shared` | Zod schemas, endpoint list, advice rules |
| Database | `database/migrations` | PostgreSQL with PostGIS (Supabase) |
| Infrastructure | `infra` | Bicep for Azure Container Apps |

### Data sources

- **Open-Meteo** air quality API (CAMS): current readings, history and the 72-hour forecast
- **Open-Meteo** weather API: wind direction and speed for the smoke map
- **NASA FIRMS** (VIIRS): fire hotspots. Low-confidence detections are skipped
- **ML model:** a gradient boosting model that predicts the AQI change 3 hours ahead from the last 6 hours of air and weather data. If the model cannot run, the Open-Meteo forecast for that hour is used instead

## Repository Structure

```text
atmoguard/
├── apps/
│   ├── frontend/            # Next.js web app (PWA)
│   │   ├── public/          # Service worker (sw.js)
│   │   └── src/
│   │       ├── app/         # Routes: (public) without login, (app) with login
│   │       ├── components/  # Shared UI pieces
│   │       ├── lib/         # API client, session, alerts, Web Push, mock API
│   │       └── screens/     # One component per page
│   ├── backend/             # Express API
│   │   └── src/
│   │       ├── config/      # Supabase client
│   │       ├── db/          # Queries for cities, readings and users
│   │       ├── ingestion/   # Open-Meteo and NASA FIRMS ingestion
│   │       ├── middleware/  # Auth, roles, validation, rate limits, cache headers
│   │       ├── routes/      # /api/v1 endpoints
│   │       ├── services/    # Business logic (alerts, haze, advice, family, reports)
│   │       └── api.test.ts  # API tests
│   └── ml/                  # FastAPI ML service
│       ├── notifications/   # AQI projection model, features and training
│       ├── data/            # Haze event data for evaluation
│       ├── tests/
│       └── main.py
├── packages/
│   └── shared/              # Zod contract, endpoint list and advice rules used by web and API
├── database/
│   └── migrations/          # PostgreSQL + PostGIS schema, run in order
├── infra/                   # Bicep for Azure Container Apps
├── scripts/k6/              # Load test
├── .github/workflows/       # CI, CD, Infra, Security and hourly air alerts
├── docker-compose.yml       # Local PostGIS database
└── package.json             # npm workspaces
```

## Running locally

Requirements: Node.js 24, npm, and Python 3.13 for the ML service

```bash
npm ci
npm run build:shared
```

### Web app without a backend

With `NEXT_PUBLIC_API_URL` empty, the web app uses a built-in mock API and mock sign-in. This only works in development. Production builds never use mock data

```bash
npm run dev:frontend
```

Open <http://localhost:3000>

### API

Without `SUPABASE_URL`, the API keeps data in memory and uses example cities. This is for development and tests only. In production (`NODE_ENV=production`) the API refuses to start without Supabase

```bash
npm run dev:backend
```

The API runs on <http://localhost:5000>. Point the web app to it with `NEXT_PUBLIC_API_URL=http://localhost:5000` in `apps/frontend/.env.local`

### ML service

```bash
cd apps/ml
python -m venv .venv
.venv/Scripts/activate        # Windows (macOS/Linux: source .venv/bin/activate)
pip install -r requirements-dev.txt
uvicorn main:app --port 8000
```

Set `ML_URL=http://localhost:8000` for the API to use it

### Database

Run the SQL files in `database/migrations` in order on a Supabase project, then add the cities to the `locations` table

## Environment variables

### Web app (`apps/frontend/.env.local`, build time)

| Name | Purpose |
|---|---|
| `NEXT_PUBLIC_API_URL` | API base URL without a trailing slash. Empty = mock API (development only) |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk publishable key. Empty = mock sign-in (development only) |

### API (`apps/backend/.env`)

| Name | Required | Purpose |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Production | Database |
| `CLERK_SECRET_KEY` | Production | Verifies sign-ins and reads the user's name and email |
| `CORS_ORIGIN` | Production | Allowed web origins, comma separated |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | For alerts | Web Push keys (`npx web-push generate-vapid-keys`) |
| `VAPID_SUBJECT` | No | Defaults to the first `https://` origin in `CORS_ORIGIN` |
| `CRON_SECRET` | For alerts | Protects the `/internal/*` endpoints called by the hourly workflow |
| `FIRMS_MAP_KEY` | For the smoke map | NASA FIRMS map key |
| `ML_URL` | No | ML service URL. Without it, early warnings are skipped |
| `REDIS_URL` | No | Response cache. Without it, an in-memory cache is used |
| `CLERK_JWT_KEY`, `FRONTEND_URL` | No | Optional Clerk token verification settings |
| `PORT` | No | Defaults to 5000 |

Never commit `.env` files or keys

## Tests

```bash
npm run test:shared
npm run test:backend
npm run typecheck --workspace=apps/frontend

cd apps/ml
ruff check . && ruff format --check . && pytest -q
```

## Deployment

Pushing to `main` runs:

| Workflow | What it does |
|---|---|
| `ci.yml` | Lint, typecheck, tests and Docker builds for every app |
| `cd.yml` | Builds images, pushes them to Azure Container Registry and deploys them blue-green (ML, then API, then web) |
| `infra.yml` | Applies `infra/main.bicep` with secrets from the GitHub `staging` environment |
| `security.yml` | CodeQL, dependency review and `npm audit` for production dependencies |
| `air-alerts.yml` | Hourly: ingest air data, ingest FIRMS hotspots, send alerts. Triggered by cron-job.org through `workflow_dispatch` because GitHub's own schedule is unreliable |

The GitHub `staging` environment is the production environment. The web app is served at `atmoguard.debertjamie.com` and the API at `api.atmoguard.debertjamie.com`

## Team

**Kelompok Dua Empat**, Senior Project 2026/2027, Department of Electrical and Information Engineering (DTETI), Universitas Gadjah Mada

| Name | NIM | Role |
|---|---|---|
| Muhammad Falah Aufa Anggara | 24/540500/TK/59995 | Backend and Cloud |
| Debert Jamie Chanderson | 24/540062/TK/59896 | Frontend and UI/UX |
| Harum Satiti Astyanti | 24/543492/TK/60398 | Data and AI |

AtmoGuard gives information, not medical advice. See a health professional for serious symptoms
