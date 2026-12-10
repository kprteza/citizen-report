/**
 * Refetch prefectures (s0001) + rebuild prefectureDisplay without municipalities.
 * Run: npm run build:prefectures-only
 */
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const scripts = dirname(fileURLToPath(import.meta.url));
const result = spawnSync(process.execPath, ["build-boundaries.mjs"], {
  cwd: scripts,
  stdio: "inherit",
  env: { ...process.env, CITIZEN_BUILD_PREF_ONLY: "1" },
});
process.exit(result.status === null ? 1 : result.status);