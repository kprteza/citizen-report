#!/usr/bin/env bash
# One-time setup: Cloudflare Tunnel for citizen-report-japan.com
# Prerequisites: domain on Cloudflare, docker compose running (API on :4000)
set -euo pipefail

DOMAIN="citizen-report-japan.com"
WWW_HOST="www.${DOMAIN}"
API_HOST="api.${DOMAIN}"
TUNNEL_NAME="citizen-report"
CF_DIR="${HOME}/.cloudflared"
CONFIG="${CF_DIR}/config.yml"

if ! command -v cloudflared >/dev/null 2>&1; then
  echo "Install cloudflared: brew install cloudflared"
  exit 1
fi

mkdir -p "$CF_DIR"

if [[ ! -f "${CF_DIR}/cert.pem" ]]; then
  echo "Opening browser to log in to Cloudflare..."
  cloudflared tunnel login
fi

if ! cloudflared tunnel list 2>/dev/null | grep -q "${TUNNEL_NAME}"; then
  echo "Creating tunnel '${TUNNEL_NAME}'..."
  cloudflared tunnel create "${TUNNEL_NAME}"
fi

TUNNEL_ID=$(cloudflared tunnel list | awk -v n="$TUNNEL_NAME" '$2 == n { print $1 }')
if [[ -z "$TUNNEL_ID" ]]; then
  echo "Could not find tunnel ID for ${TUNNEL_NAME}"
  exit 1
fi

echo "Routing DNS: ${DOMAIN}, ${WWW_HOST}, ${API_HOST} → tunnel ${TUNNEL_ID}"
cloudflared tunnel route dns "${TUNNEL_NAME}" "${DOMAIN}" || true
cloudflared tunnel route dns "${TUNNEL_NAME}" "${WWW_HOST}" || true
cloudflared tunnel route dns "${TUNNEL_NAME}" "${API_HOST}" || true

CREDS="${CF_DIR}/${TUNNEL_ID}.json"
cat > "$CONFIG" <<EOF
tunnel: ${TUNNEL_ID}
credentials-file: ${CREDS}

ingress:
  - hostname: ${API_HOST}
    service: http://localhost:4000
  - hostname: ${DOMAIN}
    service: http://localhost:4000
  - hostname: ${WWW_HOST}
    service: http://localhost:4000
  - service: http_status:404
EOF

echo ""
echo "Wrote ${CONFIG}"
echo ""
echo "Next steps:"
echo "  1. docker compose up -d --build   # gateway :4000"
echo "  2. cloudflared tunnel run ${TUNNEL_NAME}"
echo "  3. curl https://${DOMAIN}/privacy"
echo "  4. curl https://${API_HOST}/health"
