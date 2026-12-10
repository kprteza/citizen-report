#!/usr/bin/env node
/**
 * Dashboard-only static export at /dashboard (package main → site-index.ts for Metro).
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkgPath = path.join(root, "package.json");
const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
const originalMain = pkg.main;

pkg.main = "site-index.ts";
fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);

try {
  execSync(
    "npx expo export --platform web --clear --output-dir ../service/public/dashboard",
    {
      cwd: root,
      stdio: "inherit",
      env: {
        ...process.env,
        EXPO_PUBLIC_SITE_DASHBOARD: "1",
        // Same-origin API unless overridden (e.g. split API host in staging).
        ...(process.env.EXPO_PUBLIC_API_BASE_URL != null
          ? { EXPO_PUBLIC_API_BASE_URL: process.env.EXPO_PUBLIC_API_BASE_URL }
          : {}),
      },
    },
  );
} finally {
  pkg.main = originalMain;
  fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
}