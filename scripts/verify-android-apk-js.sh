#!/usr/bin/env bash
# Extract Hermes `assets/index.android.bundle` from a release APK and prove the
# packaged JS is the current MapLibre map — not a stale Metro/Gradle cache.
#
# Usage: bash scripts/verify-android-apk-js.sh path/to.apk
set -euo pipefail

APK="${1:-}"
if [[ -z "$APK" || ! -f "$APK" ]]; then
  echo "Usage: bash scripts/verify-android-apk-js.sh path/to.apk" >&2
  exit 1
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
unzip -p "$APK" assets/index.android.bundle > "$TMP/index.android.bundle"
if [[ ! -s "$TMP/index.android.bundle" ]]; then
  echo "Error: APK has no assets/index.android.bundle" >&2
  exit 1
fi

STRINGS="$TMP/strings.txt"
strings "$TMP/index.android.bundle" > "$STRINGS"

count() {
  grep -c -F "$1" "$STRINGS" || true
}

present() {
  local n
  n="$(count "$1")"
  printf '  PRESENT  %-40s %s\n' "$1" "$n"
  if [[ "$n" -lt 1 ]]; then
    echo "Error: expected '$1' in assets/index.android.bundle" >&2
    exit 1
  fi
}

absent() {
  local n
  n="$(count "$1")"
  printf '  ABSENT   %-40s %s\n' "$1" "$n"
  if [[ "$n" -gt 0 ]]; then
    echo "Error: stale marker '$1' still in assets/index.android.bundle" >&2
    exit 1
  fi
}

echo "==> Verifying JS bundle in $(basename "$APK") ($(wc -c < "$TMP/index.android.bundle") bytes, Hermes bytecode)"
file "$TMP/index.android.bundle" || true

absent "japanBootPreview"
present "getClusterExpansionZoom"
present "setFeatureState"
present "cr-heat-macro"
present "cr-heat-prefecture"
present "cr-heat-municipality"
present "rgba(15, 23, 42, 0.58)"
present "#a855f7"
present "cr-dots-halo"
present "macro-painted"
present "heatLayerFillMeshGeoJSON"

# Hermes often splits JSON number arrays, so accept any of these forms.
DASH_N="$(count "[3.5,4.5]")"
DASH_N2="$(count "[3.5, 4.5]")"
DASH_N3="$(count "3.5,4.5")"
DASH_KEY="$(count "line-dasharray")"
printf '  DASH     %-40s compact=%s spaced=%s csv=%s key=%s\n' \
  "[3.5, 4.5] / line-dasharray" "$DASH_N" "$DASH_N2" "$DASH_N3" "$DASH_KEY"
if [[ "$DASH_N" -lt 1 && "$DASH_N2" -lt 1 && "$DASH_N3" -lt 1 && "$DASH_KEY" -lt 1 ]]; then
  echo "Error: municipal dasharray not found in assets/index.android.bundle" >&2
  exit 1
fi

echo "==> JS bundle verification passed"
