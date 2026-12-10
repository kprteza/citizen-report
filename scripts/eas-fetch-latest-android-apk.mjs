#!/usr/bin/env node
/**
 * Download the newest finished EAS Android build APK (repo must be logged in or EXPO_TOKEN set).
 *
 *   node scripts/eas-fetch-latest-android-apk.mjs --out /tmp/app.apk
 *   node scripts/eas-fetch-latest-android-apk.mjs --out /tmp/app.apk --github-env
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const mobileDir = path.join(root, "mobile");

function runEas(args) {
  return execSync(`npm run -s eas -- ${args.join(" ")}`, {
    cwd: mobileDir,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

const outIdx = process.argv.indexOf("--out");
const outPath = outIdx >= 0 ? path.resolve(process.argv[outIdx + 1]) : "";
const githubEnv = process.argv.includes("--github-env");

if (!outPath) {
  console.error("Usage: node scripts/eas-fetch-latest-android-apk.mjs --out <apk-path> [--github-env]");
  process.exit(1);
}

const listJson = runEas(["build:list", "--platform", "android", "--limit", "1", "--non-interactive", "--json"]);
const list = JSON.parse(listJson.trim());
const build = Array.isArray(list) ? list[0] : list?.[0];
if (!build?.id) {
  console.error("No Android EAS builds found.");
  process.exit(1);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "eas-apk-"));
runEas(["build:download", build.id, "--output", tmp, "--non-interactive"]);
const apkInTmp = fs
  .readdirSync(tmp, { recursive: true })
  .map((f) => path.join(tmp, f))
  .find((p) => p.endsWith(".apk") && fs.statSync(p).isFile());
if (!apkInTmp) {
  console.error("No APK in EAS download.");
  process.exit(1);
}

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.copyFileSync(apkInTmp, outPath);
fs.rmSync(tmp, { recursive: true, force: true });

const appJson = JSON.parse(fs.readFileSync(path.join(mobileDir, "app.json"), "utf8"));
const meta = {
  buildId: build.id,
  apkPath: outPath,
  appVersion: build.appVersion ?? appJson.expo.version,
  appBuildVersion: String(build.appBuildVersion ?? process.env.GITHUB_RUN_NUMBER ?? "1"),
};

if (githubEnv && process.env.GITHUB_ENV) {
  fs.appendFileSync(
    process.env.GITHUB_ENV,
    `EAS_BUILD_ID=${meta.buildId}\nEAS_APP_VERSION=${meta.appVersion}\nEAS_APP_BUILD_VERSION=${meta.appBuildVersion}\n`,
  );
} else {
  console.log(JSON.stringify(meta));
}