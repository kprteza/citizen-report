#!/usr/bin/env node
/**
 * Dry-run or live one-off tweet to @citizenreportjp (no @-mentions).
 *
 * With X_POST_TESTING=1 (default in .env.docker) this only prints the draft.
 * To post live before go-live: X_POST_TESTING=0 X_POST_LIVE=1 npm run x:test-post -w service
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderOsmStaticMap, osmTileFetch } from "../src/infrastructure/map/osmStaticMapRenderer.js";
import { readXPostIncludeMapLinks, readXPostTestingMode } from "../src/infrastructure/social/xPostConfig.js";
import { TESTING_POST_PREFIX } from "../src/infrastructure/social/prefixedSocialPoster.js";
import { uploadMediaV2 } from "./xMediaUploadV2.mjs";

const BRAND = "【シチズン・レポート】";
const TEST_LAT = 35.68959;
const TEST_LNG = 139.70056;
const MAP_URL = `https://www.google.com/maps?q=${TEST_LAT.toFixed(5)},${TEST_LNG.toFixed(5)}`;

function loadEnvDocker() {
  const envPath = join(dirname(fileURLToPath(import.meta.url)), "../../.env.docker");
  let text;
  try {
    text = readFileSync(envPath, "utf8");
  } catch {
    console.error(`Missing ${envPath} — run x-oauth-setup.mjs first.`);
    process.exit(1);
  }
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();
    if (!process.env[key]) process.env[key] = value;
  }
}

async function mapImage() {
  return renderOsmStaticMap(
    {
      points: [{ latitude: TEST_LAT, longitude: TEST_LNG }],
      drawPath: false,
    },
    { fetcher: osmTileFetch },
  );
}

loadEnvDocker();

const testing = readXPostTestingMode(process.env);
const live = process.env.X_POST_LIVE?.trim() === "1";
const withLinks = readXPostIncludeMapLinks(process.env);
const prefix = testing || !live ? `${TESTING_POST_PREFIX} ` : "";

const body = withLinks
  ? `${prefix}${BRAND}接続テスト（公式アカウントの投稿確認）。地図 ${MAP_URL} ※テスト投稿のため関係機関へのメンションはありません。`
  : `${prefix}${BRAND}接続テスト（地図は添付画像）。※テスト投稿のため関係機関へのメンションはありません。`;

if (testing || !live) {
  console.log("Dry run — no tweet sent.");
  console.log(`(X_POST_TESTING=${process.env.X_POST_TESTING ?? "unset"}, X_POST_LIVE=${process.env.X_POST_LIVE ?? "unset"})`);
  console.log(`Map links: ${withLinks ? "on" : "off"}\n`);
  console.log(body);
  console.log("\nUse: npm test -w service — posting scenario tests");
  console.log("Live post: X_POST_TESTING=0 X_POST_LIVE=1 npm run x:test-post -w service");
  process.exit(0);
}

const accessToken = process.env.X_ACCESS_TOKEN?.trim();
if (!accessToken) {
  console.error("X_ACCESS_TOKEN is not set. Run: node service/scripts/x-oauth-setup.mjs");
  process.exit(1);
}

console.log(`Posting live tweet (map links: ${withLinks ? "on" : "off"}):\n`);
console.log(body);
console.log();

const payload: { text: string; media?: { media_ids: string[] } } = { text: body };
if (!withLinks) {
  const image = await mapImage();
  const mediaId = await uploadMediaV2(accessToken, image, "image/png");
  payload.media = { media_ids: [mediaId] };
  console.log(`Attached OSM map image (${image.length} bytes)\n`);
}

const res = await fetch("https://api.twitter.com/2/tweets", {
  method: "POST",
  headers: {
    authorization: `Bearer ${accessToken}`,
    "content-type": "application/json",
  },
  body: JSON.stringify(payload),
});

const json = (await res.json()) as { data?: { id: string } };
if (!res.ok || !json.data?.id) {
  console.error("Tweet failed:", json);
  process.exit(1);
}

const username = process.env.X_USERNAME?.trim() || "citizenreportjp";
console.log("Posted:", `https://x.com/${username}/status/${json.data.id}`);
