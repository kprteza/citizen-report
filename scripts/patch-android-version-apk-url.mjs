#!/usr/bin/env node
/**
 * Update releases/android/version.json apkUrl (e.g. point at a GitHub Release asset).
 *
 *   node scripts/patch-android-version-apk-url.mjs --apk-url https://github.com/.../file.apk
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = path.join(root, "releases", "android", "version.json");

const idx = process.argv.indexOf("--apk-url");
if (idx < 0 || !process.argv[idx + 1]) {
  console.error("Usage: node scripts/patch-android-version-apk-url.mjs --apk-url <https://...>");
  process.exit(1);
}
const apkUrl = process.argv[idx + 1];
if (!fs.existsSync(manifestPath)) {
  console.error("Missing:", manifestPath);
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
manifest.apkUrl = apkUrl;
fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
console.log("Updated apkUrl:", apkUrl);
console.log("Manifest:", manifestPath);