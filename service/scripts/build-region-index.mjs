/**
 * Builds compact region lookup data for the service (heat-map aggregation).
 * Run from repo root: npm run build:regions -w service
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const MOBILE = join(ROOT, "packages/map/src/regions");
const OUT = join(dirname(fileURLToPath(import.meta.url)), "../data");

mkdirSync(OUT, { recursive: true });

const prefectures = JSON.parse(
  readFileSync(join(MOBILE, "boundaries/prefectures.generated.json"), "utf8"),
);
const municipalities = JSON.parse(
  readFileSync(join(MOBILE, "boundaries/municipalities.generated.json"), "utf8"),
);
const catalog = JSON.parse(
  readFileSync(join(MOBILE, "municipalities.generated.json"), "utf8"),
);

const catalogByLg = Object.fromEntries(catalog.map((m) => [m.lgCode, m]));

const municipalityIndex = Object.entries(municipalities).map(([lgCode, shape]) => {
  const meta = catalogByLg[lgCode];
  return {
    lgCode,
    prefectureCode: meta?.prefectureCode ?? lgCode.slice(0, 2),
    bbox: shape.bbox,
    latitude: meta?.latitude ?? shape.label[0],
    longitude: meta?.longitude ?? shape.label[1],
  };
});

writeFileSync(join(OUT, "prefectures.json"), JSON.stringify(prefectures));
writeFileSync(join(OUT, "municipalities-index.json"), JSON.stringify(municipalityIndex));
console.log(
  `Wrote ${Object.keys(prefectures).length} prefectures, ${municipalityIndex.length} municipalities`,
);
