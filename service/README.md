# Citizen Report — Nuisance Reporting Service

Backend for the mobile app. Receives civic-nuisance reports (illegal garbage
dumping, noise nuisance, loud biker gang, accident, illegal barbecue, bear
sighting), stores them, and correlates related reports — posting a map to X and
tagging local police when a meaningful pattern is found (mentions not wired yet).

## Architecture (clean / ports & adapters)

```
src/
  domain/          Pure business logic (no I/O): geo math, travel feasibility,
                   dedupe, correlation, post-text composition, issue types.
  application/     Use cases (SubmitReport, ProcessReport) + ports (interfaces)
                   and tunable config. Depends only on domain + ports.
  infrastructure/  Adapters implementing the ports:
                     repositories/  InMemory, Postgres (RDS), DynamoDB
                     images/        S3 (+ in-memory)
                     social/        X/Twitter (+ recording fake)
                     map/           Static map renderer (+ fake)
                     police/        Japan prefectural directory
                     auth/          API-key authenticator
  interfaces/http/ Express app + bearer-auth middleware.
  composition/     The only place that wires concrete adapters together.
```

Dependencies point inward (interfaces → application → domain). Nothing in
`domain`/`application` imports a concrete adapter, so backends are swappable by
changing only the composition root.

### Swapping persistence: RDS today, DynamoDB later

`ReportRepository` is the single persistence port. Three implementations ship:
`InMemoryReportRepository`, `PostgresReportRepository` (Amazon RDS), and
`DynamoReportRepository`. The default is Postgres when `DATABASE_URL` is set,
otherwise in-memory. Switching to DynamoDB is a composition-root change only — no
use-case or domain code changes — because exact geo/time filtering lives in the
domain layer and each adapter only needs an issue-type + bounding-box + time
prefilter.

## Correlation rules

- **Loud biker gang (movement):** on a new sighting, find earlier biker-gang
  reports within a search radius (default 20 km) whose observation times are
  consistent with a single group physically travelling between the two points
  (`distance <= maxSpeed * elapsed`, default 80 km/h). On a match, render a map of
  the route and post to X (official @-mentions reserved for future go-live).
- **Garbage dumping / other stationary types (colocation):** when two or more
  reports of the same type land at effectively the same location (default 50 m),
  correlate them, render a map of the points, and post to X.
- **Duplicates:** a report from the same device, same issue type, same location
  (default 30 m) within the dedupe window is silently discarded.

All thresholds live in `application/config.ts`.

## Running

```bash
npm run dev -w service          # in-memory storage, port 4000
```

With Postgres (RDS parity):

```bash
bash service/scripts/setup-db.sh   # optional: provision local Postgres
REPORT_BACKEND=postgres \
  DATABASE_URL=postgres://citizen:citizen@127.0.0.1:5432/citizen_report \
  npm run dev -w service
```

### Map fixture (local Postgres only)

Loads a few hundred synthetic incidents spread across Japan: dense clusters
(Tokyo, Osaka, Nagoya) and sparse areas, every issue type, and times from the
last few hours through more than a year ago. Ids are stable, so running it
again updates the same rows instead of duplicating them. It does not run on
service startup, and it exits immediately when `NODE_ENV`, `APP_ENV`, or
`CITIZEN_REPORT_ENV` is `production`.

```bash
npm run db:seed -w service
npm run db:seed:clear -w service
```

Dummy rows are tagged `is_seed = TRUE` (ids `seed-map-*`, device `seed-map` /
`seed-device-*`). `--clear` / `db:seed:clear` deletes only those rows, then
rebuilds area rollups. Reports created from the app are kept. `SEED_IF_EMPTY`
on startup still inserts only the small sample, and only outside production.

### Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `SERVICE_PORT` | `4000` | HTTP port |
| `REPORT_BACKEND` | `postgres` if `DATABASE_URL` else `memory` | Persistence backend |
| `DATABASE_URL` | – | Postgres/RDS connection string |
| `API_TOKENS` | `dev-mobile-token:dev-mobile-app` | `token:clientId` pairs, comma-separated |
| `STATIC_MAP_URL` | – | Optional custom static-map HTTP provider (`?markers=…&path=…`) |
| `MAP_RENDERER` | `osm` | `osm` = OpenStreetMap tiles (default, no API key); `fake` = test placeholder |
| `COUNTRY` | `JP` | Country tag stored on reports |

The X poster and map renderer default to safe fakes (the fake poster logs what it
would post) until real credentials/URLs are configured.

### X (Twitter) OAuth 2.0

Posting uses **OAuth 2.0 user tokens** (Bearer `X_ACCESS_TOKEN`), not OAuth 1.0a
“Access Token + Access Token Secret” from the developer portal.

| Variable | Required | Source |
| --- | --- | --- |
| `X_CLIENT_ID` | Yes | X Developer Portal → OAuth 2.0 Client ID |
| `X_CLIENT_SECRET` | Yes | X Developer Portal → OAuth 2.0 Client Secret |
| `X_ACCESS_TOKEN` | Yes | OAuth setup script (Bearer token) |
| `X_REFRESH_TOKEN` | Recommended | Same script (`offline.access` scope) |
| `X_USERNAME` | No | Defaults to `citizenreportjp` (public status URLs only) |
| `X_POST_INCLUDE_MAP_LINKS` | No | `1`/`true` = Google Maps URLs in tweet text; default off (image-only, lower API cost) |
| `X_POST_TESTING` | No | `1`/`true` = testing: `[testing]` prefix, fake poster (no live tweets) |
| `STATIC_MAP_URL` | No | Optional override URL for custom static-map HTTP provider |
| `MAP_RENDERER` | No | `osm` (default) or `fake` for tests |

Docker Compose loads these from **`.env.docker`** at the repo root (gitignored).
Copy `.env.docker.example` → `.env.docker` and add at least `X_CLIENT_ID` and
`X_CLIENT_SECRET` before the first OAuth run.

**Portal settings** (app `@citizenreportjp`): callback URI
`http://127.0.0.1:1455/callback`; website / privacy URLs in
`docs/REQUIREMENTS.md` §4.8.

#### First-time token setup

From the repo root, with `X_CLIENT_ID` and `X_CLIENT_SECRET` already in
`.env.docker`:

```bash
cd /path/to/citizen-report
set -a && source .env.docker && set +a
node service/scripts/x-oauth-setup.mjs
docker compose up -d --build
```

Or: `set -a && source .env.docker && set +a && npm run x:oauth -w service`

1. Log in to X as **@citizenreportjp** when the browser opens.
2. Approve the app; the script writes `X_ACCESS_TOKEN` and `X_REFRESH_TOKEN`
   into `.env.docker`. Scopes include `media.write` for map image uploads.
3. Restart the gateway so the container picks up the new env.

#### Regenerate access / refresh tokens

Run the same commands when tokens expire or are rotated:

```bash
cd /path/to/citizen-report
set -a && source .env.docker && set +a
node service/scripts/x-oauth-setup.mjs
docker compose up -d --build
```

The script listens on `127.0.0.1:1455` for the OAuth callback. Do not commit
`.env.docker`.

#### Test post (dry run by default)

With `X_POST_TESTING=1` (default in `.env.docker`), prints the draft only — no tweet sent.
Posting scenarios are covered by `npm test -w service` (`postingScenarios.test.ts`).

Live one-off connection test before go-live:

```bash
X_POST_TESTING=0 X_POST_LIVE=1 set -a && source .env.docker && set +a
npm run x:test-post -w service
```

## API

**Public URL:** `https://api.citizen-report-japan.com` (production, via Cloudflare tunnel).
Local dev / Docker: `http://localhost:4000`.

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | – | Health check (also at `/api/v1/health`) |
| `GET` | `/api/v1/issue-types` | – | List issue types |
| `GET` | `/api/v1/reports` | Bearer | List unique reports (bbox / issue-type filters) |
| `GET` | `/api/v1/reports/heatmap` | Bearer | Pre-aggregated heat counts by region layer |
| `POST` | `/api/v1/reports` | Bearer + `X-Device-Id` | Submit a report |

`POST /api/v1/reports` body: `{ issueType, latitude, longitude, note?, observedAt?, photoBase64?, photoContentType? }`.
Responses: `201` accepted (with correlation summary), `202` duplicate_discarded,
`400` invalid, `401` unauthorized.

Health response example:

```json
{
  "status": "ok",
  "service": "citizen-report-api",
  "version": "v1",
  "time": "2026-08-30T07:00:00.000Z",
  "checks": { "database": "ok", "reportBackend": "postgres" }
}
```

## Logging

Structured JSON logs are emitted to stdout with an `area` tag:

| Area | When |
| --- | --- |
| `http` | Every API request (method, path, status, duration) |
| `submit` | Report accepted, saved, correlated, or duplicate-discarded |
| `process` | Correlation matches (movement / colocation) |
| `image` | Photo stored |
| `map` | Map image rendered |
| `social` | X post (or fake poster recording what would be posted) |
| `heat` | Heat count incremented or heatmap queried |
| `startup` | Listen, seed, backfill, shutdown |

## Concurrency and atomicity

Node.js runs a **single-threaded event loop**; many requests are handled
concurrently via async I/O and the Postgres connection pool (not one request per
OS thread).

- **Heat counts** use atomic `INSERT … ON CONFLICT DO UPDATE` in Postgres, so
  parallel increments to the same cell are safe.
- **Report save + heat increment** are separate operations (not one DB
  transaction). A crash between them could leave a saved report without an
  updated heat cell until a rebuild.
- **Duplicate detection** can race under heavy parallel load from the same device
  unless wrapped in a serializable transaction (not implemented today).

## Tests

```bash
npm run test -w service               # unit + use-case + HTTP tests (no DB)
npm run test:integration -w service   # Postgres adapter (needs DATABASE_URL)
```
