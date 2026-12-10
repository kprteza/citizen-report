#!/usr/bin/env node
/**
 * Copy an EAS preview APK into releases/ and write version.json for the gateway.
 *
 * Usage:
 *   node scripts/publish-android-apk.mjs path/to/app.apk [--version 1.0.1] [--code 2]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const androidDir = path.join(root, "releases", "android");

function usage() {
  console.error(`Usage: node scripts/publish-android-apk.mjs <apk-file> [--version x.y.z] [--code N]`);
  process.exit(1);
}

const args = process.argv.slice(2);
const apkArg = args.find((a) => !a.startsWith("--"));
if (!apkArg) usage();

const versionFlag = args.indexOf("--version");
const codeFlag = args.indexOf("--code");
const apkUrlFlag = args.indexOf("--apk-url");
const version =
  versionFlag >= 0 ? args[versionFlag + 1] : path.basename(apkArg).replace(/\.apk$/i, "");
const versionCode =
  codeFlag >= 0 ? Number(args[codeFlag + 1]) : Math.max(1, Math.floor(Date.now() / 60_000));
const apkUrlOverride = apkUrlFlag >= 0 ? args[apkUrlFlag + 1] : null;

const src = path.resolve(apkArg);
if (!fs.existsSync(src) || !src.endsWith(".apk")) {
  console.error("APK file not found:", src);
  process.exit(1);
}

fs.mkdirSync(androidDir, { recursive: true });
const baseName = path.basename(src);
const dest = path.join(androidDir, baseName);
fs.copyFileSync(src, dest);

const manifest = {
  version: version ?? "1.0.0",
  versionCode,
  apkUrl: apkUrlOverride ?? `/downloads/android/${baseName}`,
  releaseNotes: "Preview build for sideload install.",
};

fs.writeFileSync(
  path.join(androidDir, "version.json"),
  `${JSON.stringify(manifest, null, 2)}\n`,
);
console.log("Published:", dest);
console.log("Manifest:", path.join(androidDir, "version.json"));
console.log("Public URL: https://citizen-report-japan.com/downloads/android/" + baseName);