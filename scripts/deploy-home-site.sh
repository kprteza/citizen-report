#!/usr/bin/env bash
# Rsync releases/android + service/public/dashboard to the home Docker host and restart gateway.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
: "${APK_DEPLOY_HOST:?Set APK_DEPLOY_HOST}"
: "${APK_DEPLOY_USER:?Set APK_DEPLOY_USER}"
: "${APK_DEPLOY_SSH_KEY:?Set APK_DEPLOY_SSH_KEY}"
APK_DEPLOY_PATH="${APK_DEPLOY_PATH:-~/citizen-report}"

KEY_FILE="$(mktemp)"
chmod 600 "$KEY_FILE"
printf '%s\n' "$APK_DEPLOY_SSH_KEY" >"$KEY_FILE"
trap 'rm -f "$KEY_FILE"' EXIT

SSH=(ssh -i "$KEY_FILE" -o StrictHostKeyChecking=accept-new)
RSYNC_SSH="ssh -i $KEY_FILE -o StrictHostKeyChecking=accept-new"

"${SSH[@]}" "$APK_DEPLOY_USER@$APK_DEPLOY_HOST" "mkdir -p $APK_DEPLOY_PATH/releases/android $APK_DEPLOY_PATH/service/public/dashboard"

if [[ -d "$ROOT/releases/android" ]]; then
  rsync -avz -e "$RSYNC_SSH" "$ROOT/releases/android/" "$APK_DEPLOY_USER@$APK_DEPLOY_HOST:$APK_DEPLOY_PATH/releases/android/"
fi

if [[ -f "$ROOT/service/public/dashboard/index.html" ]]; then
  rsync -avz -e "$RSYNC_SSH" "$ROOT/service/public/dashboard/" \
    "$APK_DEPLOY_USER@$APK_DEPLOY_HOST:$APK_DEPLOY_PATH/service/public/dashboard/"
fi

"${SSH[@]}" "$APK_DEPLOY_USER@$APK_DEPLOY_HOST" \
  "cd $APK_DEPLOY_PATH && docker compose up -d --force-recreate citizen-report-gateway"

echo "Deployed to $APK_DEPLOY_USER@$APK_DEPLOY_HOST ($APK_DEPLOY_PATH)"