import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readApkReleaseManifest } from "./appReleases.js";

test("readApkReleaseManifest reads android/version.json", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cr-releases-"));
  const androidDir = path.join(tmp, "android");
  fs.mkdirSync(androidDir);
  fs.writeFileSync(
    path.join(androidDir, "version.json"),
    JSON.stringify({
      version: "1.0.1",
      versionCode: 2,
      apkUrl: "https://example.com/app.apk",
    }),
  );
  const prev = process.env.RELEASES_DIR;
  process.env.RELEASES_DIR = tmp;
  try {
    const m = readApkReleaseManifest();
    assert.equal(m?.version, "1.0.1");
    assert.equal(m?.apkUrl, "https://example.com/app.apk");
  } finally {
    if (prev === undefined) delete process.env.RELEASES_DIR;
    else process.env.RELEASES_DIR = prev;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});