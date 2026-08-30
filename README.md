# Citizen Report

A civic issue–reporting platform for residents to report local problems and track
them to resolution. The repository contains:

- **`mobile/`** — Cross-platform (iOS + Android) Expo / React Native app for
  reporting civic nuisances (illegal garbage dumping, noise, biker gangs,
  accidents, illegal barbecues, bear sightings) with location and optional photo.
- **`service/`** — Backend API for the mobile app (Express + clean architecture).
  Stores reports in Postgres, correlates related reports, pre-aggregates heat-map
  counts, and posts a map to X tagging local police when a pattern is found.
  Japan-first.

`service/` is an npm workspace; `mobile/` is a standalone Expo package. See
`service/README.md` and `mobile/README.md` for details.

## Requirements

- Node.js >= 20 (developed on Node 22)
- npm >= 10
- Docker (optional, recommended for Postgres-backed local testing)

## Getting started

```bash
npm ci                 # install workspace dependencies
npm run dev:service    # API on http://localhost:4000 (in-memory unless DATABASE_URL is set)
```

### Docker (recommended)

```bash
docker compose up --build    # Postgres :5432, mobile API :4000
docker compose exec postgres psql -U citizen -d citizen_report -c "SELECT * FROM reports;"
```

Optional secrets (X OAuth, etc.) go in **`.env.docker`** at the repo root
(gitignored; copy from `.env.docker.example`). To (re)generate X access tokens:

```bash
set -a && source .env.docker && set +a
node service/scripts/x-oauth-setup.mjs
docker compose up -d --build
```

See `service/README.md` for X OAuth details.

See `docs/REQUIREMENTS.md` for the full local mobile-testing workflow.

## Backend URL

| Environment | URL |
| --- | --- |
| **Production** | `https://api.citizen-report-japan.com` |
| **Local (Docker / dev)** | `http://localhost:4000` |

Set `EXPO_PUBLIC_API_BASE_URL` in the mobile app to match your environment.

## Health check

```bash
curl http://localhost:4000/health
curl http://localhost:4000/api/v1/health
```

Returns JSON with `status`, `service`, `version`, `time`, and (when Postgres is
configured) `checks.database: ok`.

## Common commands

| Command | Description |
| --- | --- |
| `npm run dev` | Run the service dev server |
| `npm run docker:up` | Start Postgres + API via Docker Compose |
| `npm run build` | Type-check and build the service |
| `npm run typecheck` | Type-check the service |
| `npm run lint` | Lint the service (ESLint) |
| `npm run test` | Run service tests (`node:test`) |
| `npm start` | Run the compiled service (after `npm run build`) |

## API overview

The mobile API lives under `/api/v1/`. See `service/README.md` for the full
endpoint list, auth headers, and request/response shapes.

## Cloud Agent environment

`.cursor/environment.json` configures the Cloud Agent dev environment: `npm ci`
installs dependencies, and a `service` terminal runs the API on port 4000.
