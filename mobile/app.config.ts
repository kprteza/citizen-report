import type { ConfigContext, ExpoConfig } from "expo/config";

const siteDashboard = process.env.EXPO_PUBLIC_SITE_DASHBOARD === "1";
const explicitVersionCode = process.env.ANDROID_VERSION_CODE
  ? Number(process.env.ANDROID_VERSION_CODE)
  : undefined;
const googleMapsApiKey = process.env.GOOGLE_MAPS_API_KEY?.trim();

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  owner: "tezakpr",
  main: siteDashboard ? "./site-index.ts" : config.main,
  experiments: siteDashboard
    ? { ...config.experiments, baseUrl: "/dashboard" }
    : config.experiments,
  runtimeVersion: { policy: "appVersion" },
  updates: {
    url:
      process.env.EXPO_PUBLIC_UPDATES_URL ??
      "https://updates.citizen-report-japan.com/api/manifest",
    enabled: process.env.EXPO_PUBLIC_UPDATES_ENABLED !== "false",
    checkAutomatically: "ON_LOAD",
    fallbackToCacheTimeout: 0,
  },
  android: {
    ...config.android,
    ...(explicitVersionCode != null ? { versionCode: explicitVersionCode } : {}),
    ...(googleMapsApiKey
      ? {
          config: {
            ...config.android?.config,
            googleMaps: { apiKey: googleMapsApiKey },
          },
        }
      : {}),
  },
  plugins: (config.plugins ?? []).includes("expo-updates")
    ? config.plugins
    : [...(config.plugins ?? []), "expo-updates"],
});