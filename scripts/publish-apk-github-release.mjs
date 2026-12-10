#!/usr/bin/env node
/**
 * Upload an APK to GitHub Releases and write releases/android/version.json with the asset URL.
 *
 * Requires GITHUB_TOKEN (contents: write) and optional GITHUB_REPOSITORY (owner/repo).
 *
 *   GITHUB_TOKEN=ghp_... node scripts/publish-apk-github-release.mjs path/to.apk
 *   GITHUB_TOKEN=... node scripts/publish-apk-github-release.mjs path/to.apk --tag android/v1.0.0
 */
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

function repoSlug() {
  if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY;
  const url = execSync("git config --get remote.origin.url", { cwd: root, encoding: "utf8" }).trim();
  const m = url.match(/github\.com[:/](.+?)(?:\.git)?$/);
  if (!m) throw new Error("Could not parse GitHub repo from origin URL");
  return m[1];
}

const args = process.argv.slice(2);
const apkPath = args.find((a) => !a.startsWith("--"));
const tagIdx = args.indexOf("--tag");
if (!apkPath) {
  console.error("Usage: GITHUB_TOKEN=... node scripts/publish-apk-github-release.mjs <apk> [--tag android/vX.Y.Z]");
  process.exit(1);
}

const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.error("Set GITHUB_TOKEN (fine-grained or classic with repo + contents write).");
  process.exit(1);
}

const apk = path.resolve(apkPath);
if (!fs.existsSync(apk)) {
  console.error("APK not found:", apk);
  process.exit(1);
}

const mobileDir = path.join(root, "mobile");
const version = JSON.parse(fs.readFileSync(path.join(mobileDir, "app.json"), "utf8")).expo.version;
const tag = tagIdx >= 0 ? args[tagIdx + 1] : `android/v${version}-local`;
const repo = repoSlug();
const baseName = path.basename(apk);
const versionCode = Number(process.env.ANDROID_VERSION_CODE ?? "1");

const headers = {
  Authorization: `Bearer ${token}`,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
};

async function gh(pathname, opts = {}) {
  const res = await fetch(`https://api.github.com${pathname}`, { ...opts, headers: { ...headers, ...opts.headers } });
  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (!res.ok) {
    throw new Error(`${res.status} ${pathname}: ${typeof body === "object" ? JSON.stringify(body) : body}`);
  }
  return body;
}

let release = await gh(`/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`).catch(() => null);
if (!release) {
  release = await gh(`/repos/${repo}/releases`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      tag_name: tag,
      name: `Citizen Report Android ${version}`,
      prerelease: true,
      generate_release_notes: true,
    }),
  });
}

const uploadUrl = release.upload_url.replace(/\{.*\}$/, "");
const apkBuf = fs.readFileSync(apk);
const uploadRes = await fetch(`${uploadUrl}?name=${encodeURIComponent(baseName)}`, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/vnd.android.package-archive",
  },
  body: apkBuf,
});
const asset = await uploadRes.json();
if (!uploadRes.ok) {
  throw new Error(`Upload failed: ${JSON.stringify(asset)}`);
}

const apkUrl = asset.browser_download_url;
const androidDir = path.join(root, "releases", "android");
fs.mkdirSync(androidDir, { recursive: true });
fs.copyFileSync(apk, path.join(androidDir, baseName));
fs.writeFileSync(
  path.join(androidDir, "version.json"),
  `${JSON.stringify(
    {
      version,
      versionCode,
      apkUrl,
      releaseNotes: "Preview build for sideload install (GitHub Releases).",
    },
    null,
    2,
  )}\n`,
);

console.log("GitHub Release:", release.html_url);
console.log("APK download:", apkUrl);
console.log("Local manifest: releases/android/version.json");