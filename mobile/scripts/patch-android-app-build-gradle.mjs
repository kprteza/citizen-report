#!/usr/bin/env node
/**
 * Post–expo-prebuild patches for release JS bundling:
 * - Metro --reset-cache on every bundle
 * - Gradle bundle tasks track workspace module sources (packages/map, etc.)
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const buildGradlePath = process.argv[2];
if (!buildGradlePath) {
  console.error("Usage: patch-android-app-build-gradle.mjs <android/app/build.gradle>");
  process.exit(1);
}

const APPLY_MARKER = "workspace-bundle-inputs.generated.gradle";
let s = fs.readFileSync(buildGradlePath, "utf8");

if (!s.includes('extraPackagerArgs = ["--reset-cache"]')) {
  if (!s.includes("extraPackagerArgs")) {
    console.error("Error: extraPackagerArgs not found in", buildGradlePath);
    process.exit(1);
  }
  if (s.includes("//   extraPackagerArgs = []")) {
    s = s.replace(
      /\/\/\s*extraPackagerArgs = \[\]/,
      'extraPackagerArgs = ["--reset-cache"]',
    );
  } else {
    s = s.replace(
      /extraPackagerArgs\s*=\s*\[[^\]]*\]/,
      'extraPackagerArgs = ["--reset-cache"]',
    );
  }
  if (!s.includes('extraPackagerArgs = ["--reset-cache"]')) {
    console.error("Error: failed to set extraPackagerArgs --reset-cache");
    process.exit(1);
  }
}

if (!s.includes(APPLY_MARKER)) {
  s = s.trimEnd() + `\n\napply from: new File(rootDir, "../scripts/workspace-bundle-inputs.generated.gradle")\n`;
}

fs.writeFileSync(buildGradlePath, s);
console.log("Patched", buildGradlePath);