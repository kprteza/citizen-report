import fs from "node:fs";
import path from "node:path";
import type { Express } from "express";
import express from "express";

export interface ApkReleaseManifest {
  version: string;
  versionCode: number;
  apkUrl: string;
  releaseNotes?: string;
}

/** Latest sideload APK metadata from `releases/android/version.json`. */
export function readApkReleaseManifest(): ApkReleaseManifest | null {
  const dir = process.env.RELEASES_DIR;
  if (!dir?.trim()) return null;
  const file = path.join(path.resolve(dir), "android", "version.json");
  if (!fs.existsSync(file)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as ApkReleaseManifest;
    if (
      typeof parsed.version !== "string" ||
      typeof parsed.versionCode !== "number" ||
      typeof parsed.apkUrl !== "string" ||
      !parsed.apkUrl
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/** Serves `releases/` at `/downloads` (APK + version.json for sideload updates). */
export function mountAppReleases(app: Express): void {
  const dir = process.env.RELEASES_DIR;
  if (!dir?.trim()) return;
  const resolved = path.resolve(dir);
  if (!fs.existsSync(resolved)) {
    return;
  }
  app.use(
    "/downloads",
    express.static(resolved, {
      index: false,
      maxAge: "1h",
      setHeaders(res, filePath) {
        if (filePath.endsWith(".apk")) {
          res.setHeader(
            "Content-Type",
            "application/vnd.android.package-archive",
          );
        }
      },
    }),
  );
}