# Citizen Report — Product Requirements

Living document of requirements so nothing is lost between iterations. Status
tags: **DONE**, **IN PROGRESS**, **PLANNED**.

Product: a civic nuisance reporting platform for Japan. Residents install a mobile
app, report local issues (with location and optional photo), and a backend
correlates related reports and alerts local police via social media (X).

---

## Phase 1 — Foundation — **DONE**

### Mobile app (Expo / React Native, iOS + Android)
- Requests location permission on launch; submitting requires a location.
- Report button + selection of issue types:
  `illegal_garbage_dumping`, `noise_nuisance`, `biker_gang`, `accident`,
  `illegal_barbecue`, `bear_sighting`.
- Optional photo (camera or library).
- Authenticated submission (bearer token + per-install device id).
- Silently discards duplicate reports from the same device at the same location
  (client-side, backed by server-side dedupe).

### Backend service (clean architecture — ports & adapters)
- `POST /api/v1/reports` (auth), `GET /api/v1/issue-types`, `GET /health`.
- Persistence port with **RDS/Postgres** (default) and **DynamoDB** adapters;
  switching backends is a composition-root change only.
- Image storage (S3), social poster (X), map renderer, police directory, and
  authenticator are all ports with safe fakes by default.
- Correlation:
  - **Biker gang (movement):** correlate a new sighting with earlier ones within
    a search radius (10–20 km) only when the observation times are consistent
    with a single group physically travelling between the two points. On a match,
    render a route map and post to X tagging local police.
  - **Garbage dumping / other stationary types (colocation):** 2+ same-type
    reports at the same location are correlated and posted to X.
  - **Duplicates:** same device + type + location within a window are discarded.
- Japan-first configuration (units, timezone, prefectural police handles).

---

## Phase 2 — App shell & core screens — **DONE**

1. **Bottom tab bar** with four tabs: **Report**, **History**, **Dashboard**,
   **Settings**. The selected tab's icon + label are highlighted.
   > The 4th tab was originally **Donate**; per Phase 2.2 it becomes **Settings**
   > and donations move inside it.
2. **Fast report flow (two steps):**
   - Step 1: a list of report types — one tap selects and advances.
   - Step 2: a details page with an **optional photo preview in the top half** and
     an **optional text box in the bottom half**.
   - **Submit** button is **full-width, red, positioned just above the bottom
     tab bar**.
3. **Report history:** locally cached list of the device's reports; each entry
   links to the social media post if one was created for that report.
4. **Dashboard v1:** aggregates reports by type for **all time, month, week, day**.
   > Superseded by the **Map Dashboard** in Phase 2.1 below.

---

## Phase 2.1 — Map Dashboard — **DONE**

Redesign the Dashboard into a map-first view styled after the attached mockups
(a weather-app style). Reference mockups (in `docs/mockups/`):

- `dashboard_national_map.png` — National scope: dark map with data overlay,
  scope tabs, info card. ![National](mockups/dashboard_national_map.png)
- `dashboard_local_map.png` — Local scope: zoomed to the user's area with the
  jurisdiction boundary highlighted and a summary card.
  ![Local](mockups/dashboard_local_map.png)
- `dashboard_map_layer_view.png` — Map with a selected layer, a legend/scale row
  under the title, a floating layers button (bottom-right), and a status/clock.
  ![Map layer view](mockups/dashboard_map_layer_view.png)
- `dashboard_layer_selector.png` — The **"Select Layer"** bottom sheet that
  **expands from the bottom**, listing layers with icons; the active layer is
  highlighted. ![Layer selector](mockups/dashboard_layer_selector.png)

### Requirements

1. **Map-first dashboard**: full-screen dark map (Japan) that plots reports as
   markers/overlay, replacing the current list-style dashboard.
2. **Scope tabs** at the top: **National** / **Local** / **[saved region]**
   (Local/region zooms to a saved region and highlights its jurisdiction, per
   `dashboard_local_map.png`). The selectable regions come from the user's
   **Saved Regions** (up to 3 — see Settings, Phase 2.2).
3. **Layer selector to choose report type**:
   - A floating **layers button** (bottom-right) opens an **expanding "Select
     Layer" bottom sheet** (per `dashboard_layer_selector.png`).
   - The sheet lists the report types as layers (each with an icon); selecting
     one filters the map to that report type. The **active layer is highlighted**.
   - Include an "All types" option in addition to the six individual types.
   - (This is the "layer dropdown to select report type".)
4. **Legend row** under the layer title showing a **color per report type**
   (a marker/type legend). **Not** an earthquake-magnitude scale — the mockups
   are from another app and that legend is only a layout reference, not a
   requirement. Severity may optionally be encoded (e.g. marker size/opacity).
5. **Bottom info card** summarizing the current scope/layer (e.g. counts,
   most recent report), per the mockups.
6. **Data rule — biker gang de-duplication of correlations:** when displaying or
   counting **biker gang** reports on the dashboard/map, **use only the first
   (originating) report of each correlated group and ignore the correlated
   follow-on sightings.** A single moving gang must appear as one origin point /
   be counted once, not once per correlated sighting. (Other report types are
   unaffected.)

### Decisions (confirmed) & open questions

Confirmed:
- **Platform:** **mobile app only** for regular users. The map dashboard is a
  mobile screen. There is **no user-facing web UI**; a future Web Admin &
  Power-User Portal will be added to `service/` (see Future Phases).
- **Legend:** color per **report type**; no earthquake-magnitude scale.
- **Regions:** the Local/region scope uses the user's **Saved Regions (up to 3)**
  managed in Settings.

Open questions:
- **Map provider:** Expo/React Native needs a map. Options: `react-native-maps`
  (Google/Apple tiles; limited on Expo web) or a WebView/MapLibre approach.
  Proposed: `react-native-maps` for native + a graceful fallback on web.
  Confirm preference, and whether an API key/tiles provider is available.
- **Data source:** the dashboard currently reads **local history** only. A map of
  reports across a region implies a **backend read API** (e.g.
  `GET /api/v1/reports?issueType=...&bbox=...`), which does not exist yet.
  Confirm whether the map shows (a) only this device's reports, or (b) all
  reports from the service (requires a new list endpoint).
- **"First report" for biker gang:** confirm the correlation grouping is computed
  server-side (the service knows the correlated `matchedReportIds`) and exposed
  so the client can collapse a group to its origin; otherwise define the client
  rule.

---

## Phase 2.2 — Settings tab (replaces Donate) — **DONE**

The 4th bottom tab becomes **Settings**; donations move inside it. Layout/style
referenced from `docs/mockups/settings_screen.png` (only the structure is a
reference; branding/content is ours).

![Settings mockup](mockups/settings_screen.png)

### Requirements

1. **Rename tab** Donate → **Settings** (with a settings/gear icon). Highlighted
   when selected, like the other tabs.
2. **Saved Regions (up to 3)** at the top of Settings:
   - Shows the list with a count (e.g. "Saved Regions 1 / 3") and Edit/remove.
   - **Add a region two ways:**
     - **GPS / current location** — register the region for where the user is now.
     - **Manual by region** — pick a region (e.g. prefecture / municipality).
   - Enforce a **maximum of 3** saved regions.
   - These saved regions populate the Dashboard's Local/region scope tabs
     (Phase 2.1) — the dashboard supports **up to 3 regions**.
3. **Donations** moved here as a section (the former Donate content: supporter
   message + tiers + donate action).
4. **App settings** (per mockup, keep what we need):
   - **Language** (English / 日本語) with the current value shown.
   - **Appearance** (theme).
   - **Notifications** (preferences; ties to Phase 3 local notifications).
   - **Widget Settings** (optional / later).
5. **About this app** section: **Version**, **News**, **Remarks**,
   **Terms of Service**, **Privacy Policy**, **License Information**,
   **Contact Us**.

### Open questions
- **Region granularity for manual selection:** prefecture only, or
  prefecture → municipality? (Affects the Local map zoom + boundary highlight.)
- Which About items are needed at launch vs. later (News/Remarks/Widgets)?

---

## Phase 3 — **PLANNED**

1. **AI image processing:** blur sensitive data (faces, license plates, etc.) in
   attached photos **before** posting to social media.
   - Implement behind a port (e.g. `ImageRedactor`) so the model/provider is
     swappable; runs in the backend processing pipeline before `SocialPoster`.
2. **Authentication / sign-in from the app:**
   - OAuth sign-in.
   - Password sign-in + password reset.
   - OTP sign-in / OTP reset.
   - Behind the existing `Authenticator` port; requires provider decision
     (e.g. AWS Cognito, Auth0, or custom) and secrets.
3. **Local notifications** to users about nearby reports **without being noisy**
   (rate-limited / batched / relevance-filtered; respect quiet hours).

---

## Phase 4 — Mobile polish, monetization & resilience — **PLANNED**

### 4.1 Full internationalization (i18n) — **PLANNED**

**Problem:** Language in Settings only updates the picker label. UI strings stay
English. Issue types use English title + Japanese subtext instead of a single
locale-appropriate label.

**Requirements:**

1. Adopt proper i18n (`expo-localization` + `i18next` or equivalent). All
   user-visible strings live in locale files (`en`, `ja`).
2. Changing language in Settings **immediately** re-renders the whole app (tabs,
   screens, buttons, errors, issue types, layer names).
3. **One label per locale** — no bilingual “English bold + 日本語 subtext” pattern.
   Japanese mode shows only Japanese; English mode shows only English.
4. Persist language choice (AsyncStorage) and restore on launch.
5. Tests: locale switching, key string coverage, issue-type labels per locale.

### 4.2 Support & in-app payments — **PLANNED**

Rename **Supporters Club** → **Support**.

**Requirements:**

1. **Support** section in Settings with:
   - One-time tip / donation.
   - Optional recurring subscription (e.g. monthly supporter).
2. Payment methods (platform-native first):
   - **iOS:** Apple In-App Purchase (StoreKit) — consumable (one-time) +
     auto-renewable subscription.
   - **Android:** Google Play Billing — same shapes.
   - **Card** (optional later): Stripe or similar for web/admin; not required for
     v1 if store billing covers mobile.
3. No payment UI on the Report tab — must not slow reporting.
4. Receipt validation server-side before granting “supporter” perks (if any).

### 4.3 Advertising — **PLANNED**

**Requirements:**

1. **Banner ads** on: **Dashboard**, **History**, **Settings**.
2. **No ads** on the **Report** flow (type list, details, submit) — reporting
   must stay one-tap fast with zero ad friction.
3. Ad provider: Google AdMob (or Expo ads module). Configurable test unit IDs in
   dev; production IDs via EAS secrets.
4. Respect “Remove ads” if user is an active subscriber (ties to §4.2).

### 4.4 Submit confirmation — **PLANNED**

Before sending a report:

1. Show a **confirmation step** (or modal) with warning copy, e.g. *“Please only
   submit valid reports.”* (fully i18n).
2. User must explicitly confirm (not just tap Submit again on the same screen).
3. Report tab still ≤2 steps to reach confirmation; confirmation is the final
   gate, not an extra navigation maze.

### 4.5 Offline queue & retry — **PLANNED**

When the API is unreachable (server down, domain offline, no network):

1. **Queue reports locally** (persisted — survive app restart).
2. Do **not** drop the user’s report; show subtle “pending sync” state in History.
3. On reconnect, **flush the queue** via `POST /api/v1/reports`.
4. Send the **original `observedAt`** (and client-side `queuedAt` if needed) so
   server-side correlation and dedupe use the time the incident was observed, not
   the retry time.
5. Idempotent retry: same device + payload should not create duplicates (align
   with server dedupe or add client `idempotencyKey`).
6. Tests: offline enqueue, flush on online, timestamp preservation, duplicate
   retry handling.

### 4.6 Test quality bar — **PLANNED**

1. **Every module with logic** has tests — mobile (`domain`, `dedupe`, `api`,
   `history`, `queue`, `i18n`), service (domain, use cases, HTTP, adapters).
2. Tests must assert **real behaviour** (offline queue, locale switch, dedupe
   windows, auth failures) — not “renders without crashing” or tautologies.
3. CI blocks merge if tests or coverage thresholds fail (threshold TBD; start with
   80% on `domain` + `application` + mobile `src/domain` / `src/api`).
4. Integration test: mobile API client against service test server; Postgres
   adapter tests already exist for service.

### 4.7 Photo storage lifecycle — **PLANNED**

**Goal:** Hold photos only long enough to build the social post, then delete.

| Environment | Storage | Lifecycle |
|-------------|---------|-----------|
| **Local dev** | `InMemoryImageStore` (current default) | OK — no persistence needed |
| **Production** | **S3** (or compatible bucket) via `ImageStore` port | Upload on submit → attach URL/key to correlation map render → **delete object** after successful `SocialPoster` post (or after 24h TTL as safety net) |

1. Do **not** keep photos in Postgres blobs long-term — store `photo_key` only.
2. Social post uses a **temporary signed URL** or inlined map image, not the raw
   photo, unless policy requires evidence retention (future legal hold flag).
3. Tests: store → post → delete; failed post retains until retry or TTL.

### 4.8 Social media (X) — dev & staging — **PLANNED**

| Mode | Implementation |
|------|----------------|
| **Default dev** | `FakeSocialPoster` — logs post text + map URL; no network (**exists**) |
| **Staging** | Real X API credentials on a **private test account**; posts unlisted or to a dedicated `@CitizenReportDev` handle |
| **Production** | Real account + police tags |

**X Developer Portal URLs (use on citizenreportjp app):**

| Field | URL |
|-------|-----|
| Website URL | `https://citizen-report-japan.com/` |
| Privacy Policy | `https://citizen-report-japan.com/privacy` |
| Callback URI (OAuth setup) | `http://127.0.0.1:1455/callback` |

Served by the same gateway as the API (`/` and `/privacy` HTML pages). Add
`citizen-report-japan.com` and `www` to the Cloudflare tunnel ingress (see
`cloudflare/config.yml.example`).

**Post language:** X posts use Japanese copy with brand **【シチズン・レポート】**.
Location is shown via an attached **OpenStreetMap** image by default (`MAP_RENDERER=osm`,
no API key). Set `X_POST_INCLUDE_MAP_LINKS=1` to include Google Maps URLs in tweet
text instead (`domain/postContent.ts`).

1. Wire `XSocialPoster` when `X_CLIENT_ID`, `X_CLIENT_SECRET`, and
   `X_ACCESS_TOKEN` are set in `.env.docker`; keep fake as fallback.
2. **OAuth setup / token refresh** (repo root):
   `set -a && source .env.docker && set +a && node service/scripts/x-oauth-setup.mjs`
   then `docker compose up -d --build`. Full steps: `service/README.md`.
3. Tests: fake poster records payload; X adapter unit-tested with mocked HTTP.

---

## Architecture decisions — **UPDATED 2026-08-30**

### Single backend deployment (`service` only)

| Package | Port | DB | Used by |
|---------|------|-----|---------|
| **`service/`** | 4000 | Postgres | **Mobile app** (product) |

**Decision:** **`service/`** is the **only** runtime backend for mobile and
future admin APIs. Add admin routes to `service/` (or a
`service/src/interfaces/http/admin/` module) when the Web Admin portal is built.

Benefits: one Docker image, one deploy, one database (Postgres), simple Cloudflare
Tunnel (`api.citizen-report-japan.com` → one container).

The legacy SQLite `server/` + Vite `client/` web demo has been **removed** from
the repo.

### Docker Compose — slim stack for current strategy

**Current hosting:** Mac + Docker + Cloudflare Tunnel (`docs/HOME_HOSTING.md`).

| Container | Required now? | Notes |
|-----------|---------------|-------|
| **`postgres`** | **Yes** | Mobile API persistence |
| **`citizen-report-gateway`** | **Yes** | Mobile API |

### Hosting cost strategy — **UPDATED**

- **Now:** Mac + Cloudflare Tunnel + domain — **~$0/mo** infra (+ domain ~$12/yr).
- **Later (traffic / revenue):** cheap VPS or serverless — not EKS until justified.
- EKS Terraform in `terraform/` is **deferred**; see Phase 5.

---

## Future Phases (later)

### Web Admin & Power-User Portal — **PLANNED (later phase)**

Regular users are served **only by the mobile app**. A separate **web UI** is for
staff / power users, not the public:
- **Admin UI:** moderation, managing reports, configuring correlation thresholds,
  police-handle directory, and reviewing/curating social posts.
- **Power-user access with roles:**
  - **Journalists:** read/search access to (appropriate) report data and trends.
  - **Police:** access to reports/alerts relevant to their jurisdiction.
  - **Developers:** API keys / debugging / integration access.
- **Role-based access control** with authentication (see Phase 3 auth).
- Build admin routes in **`service/`** with a new web frontend when needed.

---

## Phase 5 — Infrastructure, CI/CD & release — **IN PROGRESS**

### Hosting strategy (current) — **ACTIVE**

| Layer | Choice |
|-------|--------|
| Domain | `citizen-report-japan.com` (Cloudflare) |
| API | `https://api.citizen-report-japan.com` → Cloudflare Tunnel → Mac Docker |
| Admin (later) | `https://admin.citizen-report-japan.com` → optional web UI |
| Database | Postgres in Docker (local); RDS when on VPS/cloud |

See `docs/HOME_HOSTING.md`.

### Local development with Docker — **DONE (scaffold)**

**Default stack** (mobile only):

```bash
docker compose up --build    # postgres + citizen-report-gateway
```

| Service | Port | Role |
|---------|------|------|
| `postgres` | 5432 | Mobile API database |
| `citizen-report-gateway` | 4000 | Mobile backend |

**Check data in Postgres:**

```bash
docker compose exec postgres psql -U citizen -d citizen_report \
  -c "SELECT id, issue_type, note, created_at FROM reports ORDER BY created_at DESC;"
```

**Mobile app:**

```env
# mobile/.env
EXPO_PUBLIC_API_BASE_URL=https://api.citizen-report-japan.com
EXPO_PUBLIC_API_TOKEN=dev-mobile-token
```

`cd mobile && npm start` → Expo Go (SDK 54).

### How mobile + backend testing works locally

| Layer | What runs | How you test |
|-------|-----------|--------------|
| **Mobile UI** | Expo dev server on your Mac (`npm start` in `mobile/`) | Expo Go on phone scans QR; JS hot-reloads |
| **Mobile API** | `service/` on port 4000 | Phone calls `http://<lan-ip>:4000` — not `localhost` |
| **Database** | Postgres in Docker (or RDS in cloud) | `psql` / API list endpoint |

Production-like local flow: **Docker Compose** → point Expo at LAN IP → submit from
phone → query Postgres. No app-store build required until you are ready to publish.

### AWS infrastructure (Terraform) — **DEFERRED**

`terraform/` (EKS, RDS, WAF) remains for **future scale**. Not used while hosting
on Mac + Cloudflare. Revisit when traffic or ad/subscription revenue covers
~$50+/mo hosting.

### CI/CD (GitHub Actions) — **DONE (scaffold)**

| Workflow | Trigger | Action |
|----------|---------|--------|
| `ci.yml` | Every PR + push to `main` | **Prettier** + ESLint + typecheck + tests + Docker build |
| `deploy-staging.yml` | Merge to `main` | Build images → ECR → deploy EKS **staging** |
| `deploy-production.yml` | Release tag `v*.*.*` published | Build images → ECR → deploy EKS **production** |

**Branch protection (configure in GitHub repo settings):**

- Require `CI / Lint, format, typecheck, test` to pass before merge to `main`.
- Require PR reviews (recommended).

**Secrets / variables to set:**

- `AWS_ROLE_ARN` (OIDC deploy role)
- `AWS_REGION` (repository variable, default `ap-northeast-1`)
- `STAGING_EKS_CLUSTER_NAME`, `PRODUCTION_EKS_CLUSTER_NAME`

### Mobile app release (not server deploy) — **PLANNED**

Mobile binaries are **not** deployed by the backend pipelines. Publishing flow:

1. **EAS Build** (Expo Application Services) builds signed `.ipa` / `.apk`.
2. **Staging profile** → internal TestFlight / Play internal testing; API URL points
   at staging ALB (`EXPO_PUBLIC_API_BASE_URL` in EAS secrets).
3. **Production profile** → App Store + Google Play; API URL points at production.
4. **EAS Submit** uploads to stores after manual QA on staging.
5. **EAS Update** (optional) ships JS-only fixes without a full store review.

Store releases are **decoupled** from backend deploys: tag a backend release when the
API is ready; ship a mobile build when the UI is ready. Both must agree on API
contract version.

### Open items

- Wire ACM TLS cert + HTTPS listener on ALB (needs a domain in Route 53).
- Create ECR repos and initial `kubectl apply -f k8s/` after first `terraform apply`.
- Add `eas.json` build profiles for staging/production mobile builds.
- GitHub Environments with approval gate for production deploy.

---

## Phase 3 — Settings, platform & monetization — **IN PROGRESS**

### 3.1 English place names — **DONE**

Municipality English names use Hepburn macrons (e.g. **Ōme**, **Tōkyō**, **Ōsaka**).
Regenerate after source data changes: `npm run build:municipalities -w mobile`.

### 3.2 Server-driven issue types — **DONE (API + mobile cache)**

Report types are defined in `service/config/issue-types.json`. The mobile app
fetches `GET /api/v1/issue-types` on launch (cached locally; bundled fallback).

**To add a type without an app store release:**

1. Edit `service/config/issue-types.json` on the server (value, labels, color, icon, correlation).
2. Restart / redeploy `citizen-report-gateway`.
3. Mobile picks up new types on next launch (or after cache clear).

**Limits:** New icons must be Ionicons names the app already supports; unknown
icons fall back to a default. Correlation logic for brand-new strategies still
needs code changes.

### 3.3 Local data cleanup — **DONE**

Settings → **Clear local history** / **Clear local cache** (queued reports,
issue-type cache, contact queue).

### 3.4 Map legend removed — **DONE**

Bottom report-type / density legend row removed from the dashboard map.

### 3.5 In-app purchases (tip + monthly supporter) — **PLANNED**

Current code uses a **dev shim** (`mobile/src/support/purchases.ts`). Production
steps:

| Step | Action |
|------|--------|
| 1 | Enroll in **Apple Developer Program** ($99/yr) and **Google Play Console** ($25 one-time). |
| 2 | Create products in App Store Connect: **consumable** `citizen_report_tip`, **auto-renewable** `citizen_report_supporter_monthly`. Mirror in Play Console. |
| 3 | Add `eas.json` profiles (`development`, `preview`, `production`) with bundle IDs. |
| 4 | Install `react-native-iap` or **RevenueCat** (optional; simplifies cross-store). |
| 5 | Replace shim in `purchases.ts` with StoreKit 2 / Play Billing purchase flows. |
| 6 | Wire **restore purchases** in Settings; persist entitlement server-side later if needed. |
| 7 | **EAS Build** signed binaries → TestFlight / internal testing → store submit. |
| 8 | Monthly tier hides ads (`AdBanner`); verify subscription status on each app open. |

No backend change required for basic IAP; optional webhook to record supporters.

### 3.6 User accounts (OAuth / email / OTP) — **PLANNED (deferred)**

**Goal:** Sign-in for a future admin portal and optional power users — **not**
required for anonymous citizen reports today.

**Zero extra hosting cost (same Mac + Postgres):**

| Method | Feasible on current infra? | Notes |
|--------|---------------------------|-------|
| Email + password | Yes | Add `users` table + bcrypt + JWT in `service/`; no third party. |
| Email OTP | Partial | Needs outbound email (free tier: Resend, SendGrid ~100/day). |
| OAuth (Google/Apple) | Yes | Validate ID tokens in `service/`; no Auth0 bill if self-implemented. |
| SMS OTP | No (low cost) | Twilio etc. costs per message. |

**Decision:** Defer until Web Admin phase. Reports stay anonymous with device id.

### 3.7 App version display — **DONE**

Settings shows `expo-constants` / `app.json` `version` (not hardcoded). For store
builds, bump `version` in `mobile/app.json` and `ios.buildNumber` /
`android.versionCode` in EAS. Align with GitHub release tags in CI optionally via
`EXPO_PUBLIC_APP_VERSION` at build time.

### 3.8 Light / dark theme — **DONE**

Settings → Appearance toggles theme; persisted locally.

### 3.9 Proximity notifications — **PLANNED**

**Requirement:** Notify users within **5 km** of a new report, filterable by type.

| Approach | Cost | Background? |
|----------|------|-------------|
| Foreground poll + local notification (`expo-notifications`) | $0 | Only while app open / brief background |
| Periodic background fetch | $0 | Unreliable on iOS |
| FCM/APNs push from server | $0 tier exists | Yes; needs device tokens + server worker |

**Recommended MVP (no new infra):** When app is foreground, poll
`GET /api/v1/reports?since=…&bbox=…` every 60s; if a new report of an enabled
type is within 5 km, fire a **local** notification.

**Full background push (later):** Store push tokens in Postgres; on report accept,
enqueue notifications for tokens within radius (PostGIS or haversine in app code).

### 3.10 Privacy policy — **DONE**

In-app privacy text (Settings). Terms of Service and License entries **removed**.

### 3.11 Contact form — **DONE**

Settings → Contact Us: optional name, subject, message. `POST /api/v1/contact`
stores in `contact_messages` table. Offline queue mirrors report queue.

---

## Change log
- Phase 1 and Phase 2 implemented.
- Phase 2.1 (Map Dashboard), Phase 2.2 (Settings tab), Phase 3, and the future
  Web Admin & Power-User Portal captured from requirements + mockups on
  2026-08-29.
- Refinements (2026-08-29): no user-facing web UI (app only); web is for a later
  admin/power-user portal; dashboard legend is by report type (no earthquake
  magnitude scale); Donate tab becomes Settings with donations nested; Settings
  adds Saved Regions (max 3, via GPS or manual) feeding the dashboard's up-to-3
  region scopes, plus Language and other app/About options.
- Implemented (2026-08-29): Phase 2.1 Map Dashboard (map with per-type markers,
  National/region scope tabs, expanding Select Layer sheet, legend, info card)
  and Phase 2.2 Settings tab. Backend adds GET /api/v1/reports and an
  isCorrelated flag; dashboards count UNIQUE ISSUES — every correlated follow-on
  (all types) is collapsed to its first report.
- Correction (2026-08-29): unique-issue collapse applies to ALL report types, not
  just biker gang, using a boolean flag on the first vs. correlated reports.
- Phase 5 (2026-08-30): Docker Compose local stack (Postgres + service + server +
  client), Terraform scaffold (staging/production: VPC, RDS, EKS, ALB, WAF), GitHub
  Actions CI (Prettier + lint mandatory) and deploy workflows (main → staging,
  release tag → production), mobile local-testing and EAS release documentation.
- Phase 4 + architecture (2026-08-30): i18n, Support/IAP, ads (not on Report),
  submit confirmation, offline queue, test bar, photo lifecycle, X dev posting;
  consolidate on `service/` only; slim Docker to postgres + service; Mac +
  Cloudflare hosting as active strategy.
