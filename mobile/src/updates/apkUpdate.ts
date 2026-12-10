import { Alert, Linking, Platform } from "react-native";
import Constants from "expo-constants";
import { apkVersionCheckUrl } from "../config";

export interface ApkReleaseInfo {
  version: string;
  versionCode: number;
  apkUrl: string;
  releaseNotes?: string;
}

function installedVersionCode(): number {
  return Constants.expoConfig?.android?.versionCode ?? 1;
}

export async function fetchApkReleaseInfo(
  signal?: AbortSignal,
): Promise<ApkReleaseInfo | null> {
  const url = apkVersionCheckUrl();
  if (!url) return null;
  const res = await fetch(url, { signal });
  if (!res.ok) return null;
  const body = (await res.json()) as ApkReleaseInfo;
  if (!body?.apkUrl || typeof body.versionCode !== "number") return null;
  return body;
}

/** Prompt to install a newer sideload APK when native code changed. */
export async function maybePromptApkUpdate(): Promise<void> {
  if (Platform.OS !== "android" || __DEV__) return;
  const url = apkVersionCheckUrl();
  if (!url) return;

  try {
    const info = await fetchApkReleaseInfo();
    if (!info) return;
    if (info.versionCode <= installedVersionCode()) return;

    const notes = info.releaseNotes?.trim();
    Alert.alert(
      "Update available",
      notes
        ? `Version ${info.version} is ready.\n\n${notes}`
        : `Version ${info.version} is ready. Download and install the new APK.`,
      [
        { text: "Later", style: "cancel" },
        {
          text: "Download",
          onPress: () => {
            void Linking.openURL(info.apkUrl);
          },
        },
      ],
    );
  } catch {
    // Offline or server not configured yet — ignore.
  }
}