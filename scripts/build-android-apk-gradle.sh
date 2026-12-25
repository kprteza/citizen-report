#!/usr/bin/env bash
# Build an Android release APK locally or in GitHub Actions using Expo prebuild + Gradle (no EAS).
#
# Usage:
#   bash scripts/build-android-apk-gradle.sh              # build APK only (for local testing)
#   bash scripts/build-android-apk-gradle.sh --publish    # build APK + write releases/android/
#
# Optional release signing env vars (if unset, uses Expo's debug keystore for preview/local testing):
#   ANDROID_KEYSTORE_PATH       Path to .keystore / .jks file
#   ANDROID_KEYSTORE_PASSWORD   Keystore password
#   ANDROID_KEY_ALIAS           Key alias
#   ANDROID_KEY_PASSWORD        Key password (defaults to ANDROID_KEYSTORE_PASSWORD)
#
# Optional version/API env vars:
#   ANDROID_VERSION_CODE        Integer versionCode (default: 1)
#   EXPO_PUBLIC_API_BASE_URL    Default: https://citizen-report-japan.com
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MOBILE="$ROOT/mobile"
PUBLISH=false
for arg in "$@"; do
  case "$arg" in
    --publish) PUBLISH=true ;;
    *) echo "Unknown arg: $arg" >&2; exit 1 ;;
  esac
done

# Locate Java (macOS Homebrew / standard JAVA_HOME)
if [[ -z "${JAVA_HOME:-}" ]]; then
  if [[ -d "/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home" ]]; then
    export JAVA_HOME="/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home"
  elif [[ -d "/Library/Java/JavaVirtualMachines/temurin-17.jdk/Contents/Home" ]]; then
    export JAVA_HOME="/Library/Java/JavaVirtualMachines/temurin-17.jdk/Contents/Home"
  elif /usr/libexec/java_home -v 17 >/dev/null 2>&1; then
    export JAVA_HOME="$(/usr/libexec/java_home -v 17)"
  fi
fi
if [[ -n "${JAVA_HOME:-}" ]]; then
  export PATH="$JAVA_HOME/bin:$PATH"
fi

if ! command -v java >/dev/null 2>&1; then
  echo "Error: JDK 17 is required for local Gradle builds." >&2
  echo "Install on macOS:" >&2
  echo "  brew install --cask temurin@17" >&2
  exit 1
fi

# Locate Android SDK
if [[ -z "${ANDROID_HOME:-}" ]]; then
  if [[ -n "${ANDROID_SDK_ROOT:-}" ]]; then
    export ANDROID_HOME="$ANDROID_SDK_ROOT"
  elif [[ -d "$HOME/Library/Android/sdk" ]]; then
    export ANDROID_HOME="$HOME/Library/Android/sdk"
  elif [[ -d "/opt/homebrew/share/android-commandlinetools" ]]; then
    export ANDROID_HOME="/opt/homebrew/share/android-commandlinetools"
  elif [[ -d "/usr/local/lib/android/sdk" ]]; then
    export ANDROID_HOME="/usr/local/lib/android/sdk"
  fi
fi
if [[ -z "${ANDROID_HOME:-}" || ! -d "$ANDROID_HOME" ]]; then
  echo "Error: Android SDK not found (set ANDROID_HOME)." >&2
  echo "Install on macOS: install Android Studio (SDK lands at ~/Library/Android/sdk) or:" >&2
  echo "  brew install --cask android-commandlinetools" >&2
  exit 1
fi
export ANDROID_SDK_ROOT="$ANDROID_HOME"

# Preview/release runtime env defaults
export EXPO_PUBLIC_API_BASE_URL="${EXPO_PUBLIC_API_BASE_URL:-https://citizen-report-japan.com}"
export EXPO_PUBLIC_ENABLE_EXTERNAL_DONATIONS="${EXPO_PUBLIC_ENABLE_EXTERNAL_DONATIONS:-true}"
# Sideload Gradle APKs must run the JS we just bundled. A leftover expo-updates
# cache from an older versionCode (same runtimeVersion / appVersion) can overlay
# stale JS — that is what made c5 look like c4 on device even though the APK
# bundle was new. Opt in with EXPO_PUBLIC_UPDATES_ENABLED=true if needed.
export EXPO_PUBLIC_UPDATES_ENABLED="${EXPO_PUBLIC_UPDATES_ENABLED:-false}"
export EXPO_PUBLIC_UPDATES_URL="${EXPO_PUBLIC_UPDATES_URL:-https://updates.citizen-report-japan.com/api/manifest}"
export EXPO_PUBLIC_APK_VERSION_URL="${EXPO_PUBLIC_APK_VERSION_URL:-https://citizen-report-japan.com/downloads/android/version.json}"
export ANDROID_VERSION_CODE="${ANDROID_VERSION_CODE:-1}"

cd "$MOBILE"

# packages/map has no dist/ build — Metro compiles ../packages/map/src via
# metro.config.js watchFolders. Still wipe Metro/Expo caches so a previous
# transform of those files cannot be treated as UP-TO-DATE.
echo "==> Clearing Metro / Expo / Gradle JS caches…"
rm -rf \
  "$MOBILE/node_modules/.cache" \
  "$MOBILE/.expo" \
  "${TMPDIR:-/tmp}/metro-cache" \
  "${TMPDIR:-/tmp}/haste-map"* \
  "$MOBILE/android/app/build/generated/assets" \
  "$MOBILE/android/app/build/generated/res/react" \
  "$MOBILE/android/app/build/intermediates/sourcemaps/react"

echo "==> Running expo prebuild (android)…"
CI=1 npx expo prebuild --platform android --clean

# Wire optional release signing keystore into generated android/app/build.gradle
if [[ -n "${ANDROID_KEYSTORE_PATH:-}" ]]; then
  if [[ ! -f "$ANDROID_KEYSTORE_PATH" ]]; then
    echo "Error: ANDROID_KEYSTORE_PATH not found: $ANDROID_KEYSTORE_PATH" >&2
    exit 1
  fi
  : "${ANDROID_KEYSTORE_PASSWORD:?Set ANDROID_KEYSTORE_PASSWORD}"
  : "${ANDROID_KEY_ALIAS:?Set ANDROID_KEY_ALIAS}"
  ANDROID_KEY_PASSWORD="${ANDROID_KEY_PASSWORD:-$ANDROID_KEYSTORE_PASSWORD}"

  ABS_KEYSTORE="$(cd "$(dirname "$ANDROID_KEYSTORE_PATH")" && pwd)/$(basename "$ANDROID_KEYSTORE_PATH")"
  cat >> "$MOBILE/android/gradle.properties" <<EOF

MYAPP_UPLOAD_STORE_FILE=$ABS_KEYSTORE
MYAPP_UPLOAD_KEY_ALIAS=$ANDROID_KEY_ALIAS
MYAPP_UPLOAD_STORE_PASSWORD=$ANDROID_KEYSTORE_PASSWORD
MYAPP_UPLOAD_KEY_PASSWORD=$ANDROID_KEY_PASSWORD
EOF

  node -e '
    const fs = require("fs");
    const p = process.argv[1];
    let s = fs.readFileSync(p, "utf8");
    const releaseSigning = `        release {
            if (project.hasProperty("MYAPP_UPLOAD_STORE_FILE")) {
                storeFile file(MYAPP_UPLOAD_STORE_FILE)
                storePassword MYAPP_UPLOAD_STORE_PASSWORD
                keyAlias MYAPP_UPLOAD_KEY_ALIAS
                keyPassword MYAPP_UPLOAD_KEY_PASSWORD
            }
        }`;
    if (!s.includes("MYAPP_UPLOAD_STORE_FILE")) {
      s = s.replace(/signingConfigs\s*\{/, "signingConfigs {\n" + releaseSigning);
      s = s.replace(/(release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/, "$1signingConfig signingConfigs.release");
      fs.writeFileSync(p, s);
    }
  ' "$MOBILE/android/app/build.gradle"
  echo "==> Configured release signing from $ABS_KEYSTORE"
else
  echo "==> No ANDROID_KEYSTORE_PATH set; building with debug signing (fine for local testing)"
fi

# Force Metro --reset-cache on every release bundle. packages/map lives outside
# mobile/, so Gradle's createBundleReleaseJsAndAssets inputs otherwise miss it.
node -e '
  const fs = require("fs");
  const p = process.argv[1];
  let s = fs.readFileSync(p, "utf8");
  if (s.includes("extraPackagerArgs = [\"--reset-cache\"]")) process.exit(0);
  if (!s.includes("extraPackagerArgs")) {
    console.error("Error: extraPackagerArgs not found in", p);
    process.exit(1);
  }
  s = s.replace(
    /\/\/\s*extraPackagerArgs = \[\]/,
    "extraPackagerArgs = [\"--reset-cache\"]",
  );
  if (!s.includes("extraPackagerArgs = [\"--reset-cache\"]")) {
    s = s.replace(
      /extraPackagerArgs\s*=\s*\[[^\]]*\]/,
      "extraPackagerArgs = [\"--reset-cache\"]",
    );
  }
  if (!s.includes("extraPackagerArgs = [\"--reset-cache\"]")) {
    console.error("Error: failed to set extraPackagerArgs --reset-cache in", p);
    process.exit(1);
  }
  fs.writeFileSync(p, s);
' "$MOBILE/android/app/build.gradle"
echo "==> extraPackagerArgs --reset-cache"

echo "==> Running Gradle :app:clean :app:assembleRelease…"
cd "$MOBILE/android"
rm -rf "$MOBILE/android/app/build/generated/assets" \
  "$MOBILE/android/app/build/generated/res/react"
./gradlew :app:clean :app:assembleRelease --no-daemon --rerun-tasks

APK_OUT="$MOBILE/android/app/build/outputs/apk/release/app-release.apk"
if [[ ! -f "$APK_OUT" ]]; then
  echo "Error: APK not produced at $APK_OUT" >&2
  exit 1
fi

VERSION="$(node -p "require('$MOBILE/app.json').expo.version")"
NAMED_APK="$MOBILE/android/app/build/outputs/apk/release/citizen-report-v${VERSION}-c${ANDROID_VERSION_CODE}.apk"
cp "$APK_OUT" "$NAMED_APK"
echo "==> Built APK: $NAMED_APK"

echo "==> Verifying packaged JS is current (not a stale Metro cache)…"
bash "$ROOT/scripts/verify-android-apk-js.sh" "$NAMED_APK"

if [[ "$PUBLISH" == "true" ]]; then
  node "$ROOT/scripts/publish-android-apk.mjs" "$NAMED_APK" \
    --version "$VERSION" \
    --code "$ANDROID_VERSION_CODE"
  echo "==> Published to releases/android/. Restart gateway if needed:"
  echo "    docker compose restart citizen-report-gateway"
fi