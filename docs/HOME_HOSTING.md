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
| `citizen-report-japan.com` | `:4000` | Website + privacy policy (X portal, stores) |
| `www.citizen-report-japan.com` | `:4000` | Same as apex (redirect optional in Cloudflare) |

---

## One-time setup

### 1. Domain on Cloudflare

You registered **citizen-report-japan.com** on Cloudflare — DNS is already managed there.

### 2. Start the stack

```bash
docker compose up -d --build
curl http://localhost:4000/health   # → {"status":"ok",...}
```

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

```bash
cloudflared tunnel run citizen-report
```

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

After `setup-cloudflare-tunnel.sh` succeeds:

```bash
brew services start cloudflared
```

Ensure `~/.cloudflared/config.yml` exists first. Pair with Docker starting at login (Docker Desktop → Start at login).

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
