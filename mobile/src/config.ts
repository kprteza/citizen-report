import type { ReportClientConfig } from "./api/reportClient";

/**
 * Runtime configuration. In a real build these come from EAS secrets / env; here
 * we read Expo public env vars with safe local defaults so the app runs against a
 * locally running service.
 */
const env: Record<string, string | undefined> =
  typeof process !== "undefined" && process.env ? process.env : {};

function pageHostname(): string | undefined {
  if (typeof window === "undefined") return undefined;
  return window.location?.hostname;
}

/**
 * Empty string = same-origin `/api/v1/...`.
 * The public dashboard bundle does not inline EXPO_PUBLIC_* (it reads `process.env`
 * through a variable), so a phone would otherwise call http://localhost:4000.
 */
export function resolveApiBaseUrl(
  e: Record<string, string | undefined> = env,
  hostname: string | undefined = pageHostname(),
): string {
  const raw = e.EXPO_PUBLIC_API_BASE_URL;
  if (raw === "same-origin") return "";
  if (raw != null && raw !== "") return raw.replace(/\/$/, "");
  if (e.EXPO_PUBLIC_SITE_DASHBOARD === "1") return "";
  if (hostname && hostname !== "localhost" && hostname !== "127.0.0.1") return "";
  // Native Expo has no page hostname. Talk to the public site, not the laptop.
  if (!hostname) return "https://citizen-report-japan.com";
  return "http://localhost:4000";
}

export const API_BASE_URL: string = resolveApiBaseUrl();

export const API_TOKEN: string =
  env.EXPO_PUBLIC_API_TOKEN ?? "dev-mobile-token";

/** Sideload / self-hosted: external tip links (Ko-fi, OFUSE). Off for Google Play builds. */
export function externalDonationsEnabledFromEnv(
  raw: string | undefined,
): boolean {
  return raw !== "false";
}

export function enableExternalDonations(): boolean {
  return externalDonationsEnabledFromEnv(env.EXPO_PUBLIC_ENABLE_EXTERNAL_DONATIONS);
}

export const UPDATES_MANIFEST_URL: string =
  env.EXPO_PUBLIC_UPDATES_URL ??
  "https://updates.citizen-report-japan.com/api/manifest";

export const UPDATES_ENABLED: boolean =
  env.EXPO_PUBLIC_UPDATES_ENABLED !== "false";

/** Full APK version check (native module changes). Empty disables the prompt. */
export function apkVersionCheckUrl(): string {
  const explicit = env.EXPO_PUBLIC_APK_VERSION_URL?.trim();
  if (explicit) return explicit;
  const base = API_BASE_URL.replace(/\/$/, "");
  return `${base}/downloads/android/version.json`;
}

export function clientConfig(deviceId: string): ReportClientConfig {
  return { baseUrl: API_BASE_URL, token: API_TOKEN, deviceId };
}

export function apiConfig(deviceId = ""): ReportClientConfig {
  return { baseUrl: API_BASE_URL, token: API_TOKEN, deviceId };
}