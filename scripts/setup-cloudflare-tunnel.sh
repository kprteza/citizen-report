#!/usr/bin/env bash
# One-time setup: Cloudflare Tunnel for citizen-report-japan.com
#
# Host cloudflared (legacy):
#   ./scripts/setup-cloudflare-tunnel.sh
#   cloudflared tunnel run citizen-report
#
# Docker Compose (recommended):
#   ./scripts/setup-cloudflare-tunnel.sh --docker
#   docker compose --profile tunnel up -d
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DOCKER_MODE=0
if [[ "${1:-}" == "--docker" ]]; then
  DOCKER_MODE=1
fi

DOMAIN="citizen-report-japan.com"
WWW_HOST="www.${DOMAIN}"
API_HOST="api.${DOMAIN}"
TUNNEL_NAME="citizen-report"
CF_DIR="${HOME}/.cloudflared"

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

HOST_CREDS="${CF_DIR}/${TUNNEL_ID}.json"

if [[ "$DOCKER_MODE" == "1" ]]; then
  DOCKER_CF="${REPO_ROOT}/cloudflare"
  DOCKER_CREDS_DIR="${DOCKER_CF}/credentials"
  CONFIG="${DOCKER_CF}/config.yml"
  mkdir -p "$DOCKER_CREDS_DIR"
  cp "$HOST_CREDS" "${DOCKER_CREDS_DIR}/${TUNNEL_ID}.json"
  chmod 600 "${DOCKER_CREDS_DIR}/${TUNNEL_ID}.json"
  BACKEND="http://citizen-report-gateway:4000"
  CRED_PATH="/etc/cloudflared/credentials/${TUNNEL_ID}.json"
else
  CONFIG="${CF_DIR}/config.yml"
  BACKEND="http://127.0.0.1:4000"
  CRED_PATH="${HOST_CREDS}"
fi

cat > "$CONFIG" <<EOF
tunnel: ${TUNNEL_ID}
credentials-file: ${CRED_PATH}

ingress:
  - hostname: ${API_HOST}
    service: ${BACKEND}
  - hostname: ${DOMAIN}
    service: ${BACKEND}
  - hostname: ${WWW_HOST}
    service: ${BACKEND}
  - service: http_status:404
EOF

if [[ "$DOCKER_MODE" == "1" ]]; then
  chmod 600 "$CONFIG"
fi

echo ""
echo "Wrote ${CONFIG}"
echo ""
if [[ "$DOCKER_MODE" == "1" ]]; then
  echo "Next steps:"
  echo "  1. docker compose up -d --build"
  echo "  2. docker compose --profile tunnel up -d"
  echo "  3. curl https://${API_HOST}/health"
else
  echo "Next steps:"
  echo "  1. docker compose up -d --build"
  echo "  2. cloudflared tunnel run ${TUNNEL_NAME}"
  echo "  3. curl https://${API_HOST}/health"
fi