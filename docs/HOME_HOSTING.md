# Local development & hosting

## Architecture

```
Phone / browser
    │  HTTPS
    ▼
api.citizen-report-japan.com  (Cloudflare edge — free TLS)
    │
    ▼
cloudflared tunnel (Mac)
    │
    ▼
localhost:4000  ←  docker compose (citizen-report-gateway + postgres)
```

HTTPS is terminated at **Cloudflare**. Your API stays HTTP on localhost — no code changes.

| Hostname | Points to | Purpose |
|----------|-----------|---------|
| `api.citizen-report-japan.com` | `:4000` | Mobile API |
| `citizen-report-japan.com` | `:4000` | Public website (HTML) + dashboard + APK downloads |
| `www.citizen-report-japan.com` | `:4000` | Same as apex (redirect optional in Cloudflare) |

### Public website (not the full mobile app)

| Path | What |
|------|------|
| `/` | Server-rendered landing (modern HTML): hero, link to map, Android APK when `releases/android/version.json` exists |
| `/dashboard/` | **Dashboard only** — same `DashboardScreen` as the app (Leaflet heat map). Build with `cd mobile && npm run build:dashboard-web` → `service/public/dashboard/` (uses **same-origin** `/api/v1/…` so it works on `127.0.0.1`, LAN IP, and `citizen-report-japan.com`; override with `EXPO_PUBLIC_API_BASE_URL` only if the API is on another host). Restart or rebuild the gateway after the first dashboard export. |
| `/privacy` | Privacy policy (HTML, for stores / X portal) |
| `/downloads/…` | APK + `version.json` from `releases/` |
| `/api/v1/…` | Mobile API |

Local full app (report / settings / tabs) stays in **Expo Go** or a native APK — not served at `/`.

---

## One-time setup

### 1. Domain on Cloudflare

You registered **citizen-report-japan.com** on Cloudflare — DNS is already managed there.

### 2. Start the stack

```bash
docker compose up -d --build
curl http://localhost:4000/health   # → {"status":"ok",...}
```

**Public map** (optional but usual for the website):

```bash
cd mobile && npm run build:dashboard-web
docker compose up -d --force-recreate citizen-report-gateway   # remounts ./service/public/dashboard
curl -sI http://127.0.0.1:4000/dashboard/ | head -1           # → HTTP/1.1 200
```

If `/dashboard/` is **404** after the first build, recreate the gateway container once (Docker sometimes binds an empty folder until recreate). Gateway logs include `dashboardPath: "/dashboard/"` when `index.html` is visible inside the container.

**Android APK on the landing page**

First keystore only (interactive, once):

```bash
cd mobile && npm install && npm run eas:login
npm run eas -- build -p android --profile preview --wait   # Yes → generate keystore
```

Then either locally:

```bash
cd .. && npm run release:apk
```

Or fully automated via GitHub Actions (set **`EXPO_TOKEN`**, deploy secrets, **`HOME_DEPLOY_ENABLED=true`** — see `docs/DISTRIBUTION.md` §2):

```bash
npm run release:site:github
```

This publishes `releases/android/version.json` + APK and refreshes `/dashboard/` on the home host; the landing page shows **Download APK** automatically.

### 3. Cloudflare Tunnel

```bash
./scripts/setup-cloudflare-tunnel.sh
```

This will:

1. Open a browser to log in to Cloudflare (pick **citizen-report-japan.com**).
2. Create tunnel `citizen-report`.
3. Add DNS records for `api` and `admin` subdomains.
4. Write `~/.cloudflared/config.yml`.

### 4. Run the tunnel

**Docker (recommended)** — tunnel in its own container on the internal network:

```bash
./scripts/setup-cloudflare-tunnel.sh --docker
docker compose up -d --build
docker compose --profile tunnel up -d
```

**Host `cloudflared`** (legacy):

```bash
./scripts/setup-cloudflare-tunnel.sh
cloudflared tunnel run citizen-report
```

See `docs/DOCKER_SECURITY.md` for hardening details.

Verify:

```bash
curl https://api.citizen-report-japan.com/health
```

### 5. Mobile app

`mobile/.env` is set to:

```env
EXPO_PUBLIC_API_BASE_URL=https://api.citizen-report-japan.com
EXPO_PUBLIC_API_TOKEN=dev-mobile-token
```

Restart Expo (`npm start` in `mobile/`) so it picks up the new URL. Works on any network — no LAN IP needed.

---

## Run on Mac login (optional)

With Docker tunnel:

- Docker Desktop → **Start at login**
- `docker compose --profile tunnel up -d` after reboot (or a launchd wrapper).

With host `cloudflared`: `brew services start cloudflared` after `~/.cloudflared/config.yml` exists.

---

## Local-only dev (same Wi‑Fi, no tunnel)

```env
EXPO_PUBLIC_API_BASE_URL=http://192.168.x.x:4000
```

---

## Check data in Postgres

```bash
docker compose exec postgres psql -U citizen -d citizen_report \
  -c "SELECT id, issue_type, note, created_at FROM reports ORDER BY created_at DESC;"
```

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| `curl` to API fails | Is `docker compose up` running? Is `cloudflared tunnel run` running? |
| DNS not resolving | Wait 1–5 min after `tunnel route dns`; check Cloudflare DNS dashboard |
| 502 from Cloudflare | API not listening on `:4000` — check `docker compose ps` |
| Expo still uses old URL | Restart `npm start` after editing `mobile/.env` |
