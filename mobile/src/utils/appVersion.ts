import Constants from "expo-constants";

/** App version from app.json / native build metadata (not hardcoded in UI). */
export function appVersion(): string {
  return (
    Constants.expoConfig?.version ??
    Constants.nativeApplicationVersion ??
    "1.0.0"
  );
}

/** Optional build number from EAS / native metadata. */
export function appBuildNumber(): string | undefined {
  return Constants.nativeBuildVersion ?? undefined;
}
