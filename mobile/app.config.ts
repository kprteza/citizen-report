import type { ConfigContext, ExpoConfig } from "expo/config";

const apiBase = process.env.EXPO_PUBLIC_API_BASE_URL ?? "http://localhost:4000";
const cleartextOk = apiBase.startsWith("http://");
const siteDashboard = process.env.EXPO_PUBLIC_SITE_DASHBOARD === "1";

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
    versionCode: Number(process.env.ANDROID_VERSION_CODE ?? "1"),
    usesCleartextTraffic: cleartextOk,
  },
  plugins: (config.plugins ?? []).includes("expo-updates")
    ? config.plugins
    : [...(config.plugins ?? []), "expo-updates"],
});