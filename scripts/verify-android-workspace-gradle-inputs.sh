#!/usr/bin/env bash
# Prove Gradle re-bundles JS when a workspace module changes (no --rerun-tasks).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MOBILE="$ROOT/mobile"
ANDROID="$MOBILE/android"
PROBE="$ROOT/packages/map/src/.gradle-workspace-input-probe.ts"

if [[ ! -d "$ANDROID" ]]; then
  echo "Error: $ANDROID missing — run expo prebuild first" >&2
  exit 1
fi

if [[ -z "${JAVA_HOME:-}" ]]; then
  if [[ -d "/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home" ]]; then
    export JAVA_HOME="/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home"
  fi
fi
[[ -n "${JAVA_HOME:-}" ]] && export PATH="$JAVA_HOME/bin:$PATH"

if [[ -z "${ANDROID_HOME:-}" && -d "/opt/homebrew/share/android-commandlinetools" ]]; then
  export ANDROID_HOME="/opt/homebrew/share/android-commandlinetools"
  export ANDROID_SDK_ROOT="$ANDROID_HOME"
fi

cd "$MOBILE"
node scripts/generate-android-workspace-bundle-inputs.mjs
node scripts/patch-android-app-build-gradle.mjs "$ANDROID/app/build.gradle"

# Touch a file under packages/map so bundle inputs change.
rm -f "$PROBE"
echo "// probe $(date +%s)" >"$PROBE"

cd "$ANDROID"
OUT="$(./gradlew :app:assembleRelease --no-daemon 2>&1)" || {
  echo "$OUT"
  rm -f "$PROBE"
  exit 1
}

rm -f "$PROBE"

if ! echo "$OUT" | grep -q "createBundleReleaseJsAndAssets"; then
  echo "Error: createBundleReleaseJsAndAssets did not run" >&2
  echo "$OUT" | tail -40
  exit 1
fi

if echo "$OUT" | grep -q "createBundleReleaseJsAndAssets UP-TO-DATE"; then
  echo "Error: createBundleReleaseJsAndAssets was UP-TO-DATE after workspace probe touch" >&2
  echo "$OUT" | grep createBundleReleaseJsAndAssets
  exit 1
fi

echo "==> Workspace Gradle bundle inputs OK (createBundleReleaseJsAndAssets re-executed)"