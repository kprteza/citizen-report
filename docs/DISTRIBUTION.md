# App distribution & monetization

Implements the self-hosted APK + OTA path from `citizen-report-roadmap.md` (Downloads). Google Play migration notes are at the end.

## 1. EAS build profiles

From `mobile/`:

```bash
cd mobile
npm install
npm run eas:login     # once — browser login
eas build:configure   # once — links Expo project ID (or: npm run eas -- build:configure)
```

| Profile | Output | Use |
|---------|--------|-----|
| `preview` | Android `.apk` | Sideload / tunnel download link |
| `production` | Android `.aab` | Google Play (later) |
| `development` | Dev client `.apk` | Local debugging with native modules |

```bash
cd mobile
npm run eas:preview
# or full publish to the website:
cd .. && npm run release:apk
```

`eas.json` sets:

- **preview** — `EXPO_PUBLIC_ENABLE_EXTERNAL_DONATIONS=true`, OTA URL, APK `version.json` URL
- **production** — donations flag **off** (Play Payments Policy), OTA off (use Play updates)

Bump native builds with `ANDROID_VERSION_CODE` in EAS env or `mobile/app.config.ts` (`android.versionCode`).

## 2. Automated build (GitHub Actions — recommended)

**One-time**

1. [Expo access token](https://expo.dev/accounts/[account]/settings/access-tokens) → GitHub repo secret **`EXPO_TOKEN`**.
2. **First Android keystore only** (EAS cannot create it in CI):  
   `cd mobile && npm run eas -- build -p android --profile preview --wait` → **Yes** to generate keystore.
3. **Deploy to your home server** (landing + `/dashboard/` + APK):
   - Secrets: **`APK_DEPLOY_HOST`**, **`APK_DEPLOY_USER`**, **`APK_DEPLOY_SSH_KEY`**
   - Variables: **`HOME_DEPLOY_ENABLED`** = `true` (deploy job is skipped if unset)
   - Variable: **`APK_DEPLOY_PATH`** (default `~/citizen-report`) — repo root on the Mac/host running Docker.

**Each release (single command)**

```bash
# APK + dashboard export + rsync + gateway recreate
npm run release:site:github

# APK only (artifact + optional deploy)
npm run release:apk:github
```

Or: GitHub → **Actions** → **Publish home site** → **Run workflow** (toggle **build_apk** / **build_dashboard** / **deploy_to_site**).

Pipeline: optional EAS preview build → `releases/android/` → optional `npm run build:dashboard-web` → **rsync** + `docker compose up -d --force-recreate citizen-report-gateway` when **`HOME_DEPLOY_ENABLED=true`**.

Without deploy: download artifacts **`android-preview-release`** and **`dashboard-web`**, then on the host:

```bash
node scripts/publish-android-apk.mjs path/to.apk
# copy service/public/dashboard from artifact
docker compose up -d --force-recreate citizen-report-gateway
```

## 3. Host the APK (Cloudflare Tunnel)

1. Place the EAS artifact under `releases/android/` (e.g. `citizen-report-1.0.1.apk`).
2. Copy `releases/android/version.json.example` → `releases/android/version.json` and set `version`, `versionCode`, `apkUrl`.
3. Ensure the gateway serves static files:

```bash
# .env or docker-compose
RELEASES_DIR=/releases
```

`docker-compose.yml` mounts `./releases` when present. Public URL:

- `https://citizen-report-japan.com/downloads/android/version.json`
- `https://citizen-report-japan.com/downloads/android/your.apk`

Add a tunnel hostname if you prefer a separate origin (optional):

```yaml
# ~/.cloudflared/config.yml — example
- hostname: updates.citizen-report-japan.com
  service: http://localhost:4000   # or a dedicated static port
```

Share the HTTPS APK link with users (Android requires HTTPS for installs from the browser).

## 4. OTA (JavaScript / UI) updates

The app uses **expo-updates** with a custom manifest URL (`EXPO_PUBLIC_UPDATES_URL`), defaulting to:

`https://updates.citizen-report-japan.com/api/manifest`

Run an open-source Expo Updates server behind the same tunnel, for example:

- [expo/custom-expo-updates-server](https://github.com/expo/custom-expo-updates-server)

Workflow (high level):

1. `eas update --branch preview` **or** export + upload bundles to your server.
2. Keep **`runtimeVersion`** aligned with `app.json` `version` for compatible OTA.
3. When you add native modules, ship a new APK and bump `versionCode` in `version.json`.

On launch, the app checks OTA first, then prompts for a full APK if `version.json` reports a higher `versionCode`.

## 5. Donations (Japan)

- **Sideload / preview builds:** Settings → Support (tip simulation today; wire Ko-fi / OFUSE links when ready).
- **Play production profile:** `EXPO_PUBLIC_ENABLE_EXTERNAL_DONATIONS=false` hides that block — use Play Billing only when you add it.

Legal/tax/visa notes in the roadmap MD are informational; confirm with official sources.

## 6. Google Play migration (later)

| Item | Self-hosted | Play Store |
|------|-------------|------------|
| Build | `preview` → `.apk` | `production` → `.aab` |
| Signing | EAS-managed keystore | **Same** keystore for upgrade continuity |
| OTA | Custom `updates.url` | Remove custom URL; Play + EAS production channel |
| Donations | External links OK in preview | Hidden via env flag; in-app products only |

## Local env (`mobile/.env`)

```env
EXPO_PUBLIC_API_BASE_URL=https://api.citizen-report-japan.com
EXPO_PUBLIC_API_TOKEN=dev-mobile-token
EXPO_PUBLIC_ENABLE_EXTERNAL_DONATIONS=true
EXPO_PUBLIC_UPDATES_URL=https://updates.citizen-report-japan.com/api/manifest
EXPO_PUBLIC_APK_VERSION_URL=https://citizen-report-japan.com/downloads/android/version.json
```

For Play-shaped local testing: `EXPO_PUBLIC_ENABLE_EXTERNAL_DONATIONS=false`.