#!/usr/bin/env bash
# Generate a local Android release keystore once (keep the .keystore file safe and NEVER commit it).
# Outputs base64 so you can paste it into GitHub repo secret ANDROID_KEYSTORE_BASE64.
set -euo pipefail

OUT="${1:-$HOME/.android/citizen-report-release.keystore}"
ALIAS="${ANDROID_KEY_ALIAS:-citizen-report}"
mkdir -p "$(dirname "$OUT")"

if [[ -f "$OUT" ]]; then
  echo "Keystore already exists: $OUT" >&2
  exit 1
fi

if ! command -v keytool >/dev/null 2>&1; then
  echo "Error: keytool not found. Install JDK 17 first (brew install --cask temurin@17)." >&2
  exit 1
fi

read -rsp "Enter keystore password (min 6 chars): " PASS
echo ""
keytool -genkeypair -v -storetype PKCS12 \
  -keystore "$OUT" \
  -alias "$ALIAS" \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -storepass "$PASS" -keypass "$PASS" \
  -dname "CN=Citizen Report, OU=Mobile, O=Citizen Report Japan, L=Tokyo, ST=Tokyo, C=JP"

echo ""
echo "Created keystore: $OUT (alias: $ALIAS)"
echo "Add these GitHub repository secrets for signed CI releases:"
echo "  ANDROID_KEYSTORE_BASE64   = (base64 output below)"
echo "  ANDROID_KEYSTORE_PASSWORD = <the password you entered>"
echo "  ANDROID_KEY_ALIAS         = $ALIAS"
echo "  ANDROID_KEY_PASSWORD      = <the password you entered>"
echo ""
base64 < "$OUT" | tr -d '\n'
echo ""