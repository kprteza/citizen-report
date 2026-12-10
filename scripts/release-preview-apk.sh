#!/usr/bin/env bash
# Build preview APK on EAS, publish to releases/android/, enable landing download link.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/mobile"
EAS=(npm run -s eas --)

if ! "${EAS[@]}" whoami >/dev/null 2>&1; then
  echo "Not logged in to Expo. Run once:"
  echo "  cd mobile && npm run eas:login"
  echo "Or set EXPO_TOKEN for CI: https://docs.expo.dev/accounts/programmatic-access/"
  exit 1
fi

echo "Starting EAS Android preview build (APK)…"
if ! "${EAS[@]}" build -p android --profile preview --non-interactive --wait; then
  echo ""
  echo "If this is the first Android build, EAS must create a keystore interactively."
  echo "Run in your own terminal (not CI):"
  echo "  cd mobile && npm run eas -- build -p android --profile preview --wait"
  echo "Answer Yes to generate a keystore, then re-run: npm run release:apk"
  exit 1
fi

TMP_APK="$(mktemp -t citizen-report.apk.XXXXXX)"
META="$(node "$ROOT/scripts/eas-fetch-latest-android-apk.mjs" --out "$TMP_APK")"
VERSION="$(node -e "console.log(JSON.parse(process.argv[1]).appVersion)" "$META")"
CODE="$(node -e "console.log(JSON.parse(process.argv[1]).appBuildVersion)" "$META")"
node "$ROOT/scripts/publish-android-apk.mjs" "$TMP_APK" --version "$VERSION" --code "$CODE"
rm -f "$TMP_APK"

echo ""
echo "Done. Restart gateway if needed:"
echo "  docker compose restart citizen-report-gateway"
echo "Landing: https://citizen-report-japan.com/"