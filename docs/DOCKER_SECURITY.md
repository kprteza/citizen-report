# Docker security

Hardening for the home-server layout (Compose + optional Cloudflare Tunnel).

## Gateway image (`service/Dockerfile`)

| Control | Implementation |
|---------|------------------|
| Non-root | UID/GID `10001` (`citizen`), no login shell |
| Minimal runtime | Multi-stage build; devDependencies pruned in build stage |
| Init | `dumb-init` reaps zombies / forwards signals |
| Health | Built-in `HEALTHCHECK` on `/health` |
| Node hardening | `NODE_OPTIONS=--disable-proto=delete` |

## Compose (`docker-compose.yml`)

| Control | Implementation |
|---------|------------------|
| Network | Dedicated `internal` bridge; tunnel talks to `citizen-report-gateway:4000` |
| Local exposure | API and Postgres bind **127.0.0.1** only (not `0.0.0.0`) |
| Read-only root | Gateway + `cloudflared` use `read_only: true` + `tmpfs` for `/tmp` |
| Caps | `cap_drop: [ALL]` on gateway and tunnel |
| Privilege | `security_opt: no-new-privileges:true` |
| Secrets | Set strong `POSTGRES_PASSWORD` and `API_TOKENS` in `.env.docker` (not defaults) |
| CPU | Each service capped at **1 CPU** (`deploy.resources.limits.cpus`) |

## Cloudflare Tunnel container

- **Profile `tunnel`** — not started by default: `docker compose --profile tunnel up -d`
- **Credentials** — `cloudflare/credentials/*.json` and `cloudflare/config.yml` are gitignored; created by `./scripts/setup-cloudflare-tunnel.sh --docker`
- **Token alternative** — In Cloudflare Zero Trust, issue a tunnel token and set `CLOUDFLARE_TUNNEL_TOKEN` in `.env.docker`. Override the service command to `["tunnel", "run"]` and remove the config/credentials volume mounts (ingress then lives in the dashboard).

Pinned image: `cloudflare/cloudflared:2024.12.2` (bump deliberately after reading release notes).

## What you should still do

1. Change `POSTGRES_PASSWORD` and `API_TOKENS` before exposing the tunnel.
2. Keep the laptop patched; disable sleep if the tunnel must stay up 24/7.
3. Do not commit `.env.docker`, tunnel JSON, or `cloudflare/config.yml`.
4. Prefer HTTPS public URLs in mobile builds; cleartext is only for LAN dev.
5. Review Cloudflare Access / firewall rules for admin paths if you add any.

Nothing is literally “unhackable”; this reduces container breakout, LAN sniffing, and accidental wide exposure.