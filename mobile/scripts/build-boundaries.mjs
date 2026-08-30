/**
 * Downloads Japan administrative boundaries and writes compact JSON bundled in the app.
 * Shapes are static assets — the app does NOT fetch boundaries at runtime.
 *
 * Municipalities: JapanCityGeoJson (MLIT N03, full resolution per city)
 * Prefectures: smartnews-smri/japan-topography (MLIT N03, 1% simplified)
 *
 * Run: npm run build:boundaries
 */
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(ROOT, "src/regions/boundaries");
const MUNI_DIR = join(OUT_DIR, "municipalities");

const PREF_GEOJSON =
  "https://raw.githubusercontent.com/smartnews-smri/japan-topography/main/data/municipality/geojson/s0010/prefectures.json";
const NIIYZ_BASE =
  "https://raw.githubusercontent.com/niiyz/JapanCityGeoJson/master/geojson";

const PREFECTURES = [
  { num: "01", code: "hokkaido", nameJa: "北海道" },
  { num: "02", code: "aomori", nameJa: "青森県" },
  { num: "03", code: "iwate", nameJa: "岩手県" },
  { num: "04", code: "miyagi", nameJa: "宮城県" },
  { num: "05", code: "akita", nameJa: "秋田県" },
  { num: "06", code: "yamagata", nameJa: "山形県" },
  { num: "07", code: "fukushima", nameJa: "福島県" },
  { num: "08", code: "ibaraki", nameJa: "茨城県" },
  { num: "09", code: "tochigi", nameJa: "栃木県" },
  { num: "10", code: "gunma", nameJa: "群馬県" },
  { num: "11", code: "saitama", nameJa: "埼玉県" },
  { num: "12", code: "chiba", nameJa: "千葉県" },
  { num: "13", code: "tokyo", nameJa: "東京都" },
  { num: "14", code: "kanagawa", nameJa: "神奈川県" },
  { num: "15", code: "niigata", nameJa: "新潟県" },
  { num: "16", code: "toyama", nameJa: "富山県" },
  { num: "17", code: "ishikawa", nameJa: "石川県" },
  { num: "18", code: "fukui", nameJa: "福井県" },
  { num: "19", code: "yamanashi", nameJa: "山梨県" },
  { num: "20", code: "nagano", nameJa: "長野県" },
  { num: "21", code: "gifu", nameJa: "岐阜県" },
  { num: "22", code: "shizuoka", nameJa: "静岡県" },
  { num: "23", code: "aichi", nameJa: "愛知県" },
  { num: "24", code: "mie", nameJa: "三重県" },
  { num: "25", code: "shiga", nameJa: "滋賀県" },
  { num: "26", code: "kyoto", nameJa: "京都府" },
  { num: "27", code: "osaka", nameJa: "大阪府" },
  { num: "28", code: "hyogo", nameJa: "兵庫県" },
  { num: "29", code: "nara", nameJa: "奈良県" },
  { num: "30", code: "wakayama", nameJa: "和歌山県" },
  { num: "31", code: "tottori", nameJa: "鳥取県" },
  { num: "32", code: "shimane", nameJa: "島根県" },
  { num: "33", code: "okayama", nameJa: "岡山県" },
  { num: "34", code: "hiroshima", nameJa: "広島県" },
  { num: "35", code: "yamaguchi", nameJa: "山口県" },
  { num: "36", code: "tokushima", nameJa: "徳島県" },
  { num: "37", code: "kagawa", nameJa: "香川県" },
  { num: "38", code: "ehime", nameJa: "愛媛県" },
  { num: "39", code: "kochi", nameJa: "高知県" },
  { num: "40", code: "fukuoka", nameJa: "福岡県" },
  { num: "41", code: "saga", nameJa: "佐賀県" },
  { num: "42", code: "nagasaki", nameJa: "長崎県" },
  { num: "43", code: "kumamoto", nameJa: "熊本県" },
  { num: "44", code: "oita", nameJa: "大分県" },
  { num: "45", code: "miyazaki", nameJa: "宮崎県" },
  { num: "46", code: "kagoshima", nameJa: "鹿児島県" },
  { num: "47", code: "okinawa", nameJa: "沖縄県" },
];

/** Max vertices per ring in the mobile bundle (full source used when smaller). */
const MAX_RING_POINTS = 120;
const FETCH_CONCURRENCY = 24;

function round(n) {
  return Math.round(n * 1e6) / 1e6;
}

function decimateRing(ring, maxPoints = MAX_RING_POINTS) {
  if (ring.length <= maxPoints) return ring;
  const out = [];
  const step = (ring.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i++) {
    out.push(ring[Math.round(i * step)]);
  }
  return out;
}

function bboxFromRing(ring) {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const [lat, lng] of ring) {
    minLat = Math.min(minLat, lat);
    maxLat = Math.max(maxLat, lat);
    minLng = Math.min(minLng, lng);
    maxLng = Math.max(maxLng, lng);
  }
  return [round(minLat), round(minLng), round(maxLat), round(maxLng)];
}

function mergeBboxes(boxes) {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const [a, b, c, d] of boxes) {
    minLat = Math.min(minLat, a);
    minLng = Math.min(minLng, b);
    maxLat = Math.max(maxLat, c);
    maxLng = Math.max(maxLng, d);
  }
  return [round(minLat), round(minLng), round(maxLat), round(maxLng)];
}

function compactRing(lngLatRing) {
  const ring = lngLatRing.map(([lng, lat]) => [round(lat), round(lng)]);
  return decimateRing(ring);
}

function ringsFromGeometry(geometry) {
  const rings = [];
  if (geometry.type === "Polygon") {
    rings.push(compactRing(geometry.coordinates[0]));
  } else if (geometry.type === "MultiPolygon") {
    for (const poly of geometry.coordinates) {
      rings.push(compactRing(poly[0]));
    }
  }
  return rings;
}

function shapeFromRings(rings) {
  const main = rings[0] ?? [];
  let lat = 0;
  let lng = 0;
  for (const [la, ln] of main) {
    lat += la;
    lng += ln;
  }
  const label = main.length ? [round(lat / main.length), round(lng / main.length)] : [0, 0];
  const bbox = mergeBboxes(rings.map(bboxFromRing));
  return { rings, label, bbox };
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

async function mapPool(items, concurrency, worker) {
  const results = new Array(items.length);
  let index = 0;
  async function run() {
    while (index < items.length) {
      const i = index++;
      results[i] = await worker(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => run()));
  return results;
}

const catalog = JSON.parse(
  readFileSync(join(ROOT, "src/regions/municipalities.generated.json"), "utf8"),
);

mkdirSync(MUNI_DIR, { recursive: true });

console.log("Prefecture boundaries…");
const prefCollection = await fetchJson(PREF_GEOJSON);
const prefectureOut = {};
for (const feature of prefCollection.features) {
  const pref = PREFECTURES.find((p) => p.nameJa === feature.properties?.N03_001);
  if (!pref) continue;
  prefectureOut[pref.code] = shapeFromRings(ringsFromGeometry(feature.geometry));
}
writeFileSync(join(OUT_DIR, "prefectures.generated.json"), JSON.stringify(prefectureOut));
console.log(`  ${Object.keys(prefectureOut).length} prefectures`);

/** Designated cities (政令市) — GeoJSON is ward-level; merge wards into one shape. */
const MULTI_WARD_PREFIXES = {
  "141003": ["1410", "1411"],
  "271004": ["2710", "2711", "2712"],
};

function wardPrefixesFor(entry) {
  return MULTI_WARD_PREFIXES[entry.lgCode] ?? [entry.lgCode.slice(0, 4)];
}

function n03CandidatesForPrefix(prefix4) {
  const root = prefix4.slice(0, 3);
  const codes = [];
  for (let i = 1; i <= 80; i++) {
    codes.push(root + String(i).padStart(2, "0"));
  }
  return codes;
}

async function fetchMunicipalityShape(entry) {
  const prefNum = entry.lgCode.slice(0, 2);
  const n03 = entry.lgCode.slice(0, 5);
  const directUrl = `${NIIYZ_BASE}/${prefNum}/${n03}.json`;
  try {
    const geo = await fetchJson(directUrl);
    const feature = geo.features?.[0];
    if (!feature?.geometry) throw new Error("no geometry");
    return shapeFromRings(ringsFromGeometry(feature.geometry));
  } catch {
    const allRings = [];
    const seen = new Set();
    for (const prefix4 of wardPrefixesFor(entry)) {
      for (const candidate of n03CandidatesForPrefix(prefix4)) {
        if (seen.has(candidate)) continue;
        seen.add(candidate);
        try {
          const geo = await fetchJson(`${NIIYZ_BASE}/${prefNum}/${candidate}.json`);
          const feature = geo.features?.[0];
          if (!feature?.geometry) continue;
          allRings.push(...ringsFromGeometry(feature.geometry));
        } catch {
          /* ward file not present */
        }
      }
    }
    if (!allRings.length) throw new Error(`no boundary for ${entry.lgCode}`);
    return shapeFromRings(allRings);
  }
}

console.log("Municipality boundaries (JapanCityGeoJson)…");
const byPrefecture = Object.fromEntries(PREFECTURES.map((p) => [p.code, []]));
const municipalityOut = {};
let fetched = 0;
let missing = 0;
const missingCodes = [];

await mapPool(catalog, FETCH_CONCURRENCY, async (entry) => {
  try {
    const shape = await fetchMunicipalityShape(entry);
    municipalityOut[entry.lgCode] = shape;
    byPrefecture[entry.prefectureCode].push(entry.lgCode);
    fetched++;
  } catch {
    missing++;
    missingCodes.push(entry.lgCode);
  }
});

for (const pref of PREFECTURES) {
  const codes = byPrefecture[pref.code];
  const subset = {};
  for (const code of codes) {
    if (municipalityOut[code]) subset[code] = municipalityOut[code];
  }
  writeFileSync(join(MUNI_DIR, `${pref.code}.generated.json`), JSON.stringify(subset));
}

writeFileSync(join(OUT_DIR, "municipalities.generated.json"), JSON.stringify(municipalityOut));
writeFileSync(join(OUT_DIR, "municipalities-by-prefecture.generated.json"), JSON.stringify(byPrefecture));

const manifest = {
  bundledInApp: true,
  municipalitySource: "niiyz/JapanCityGeoJson (MLIT N03)",
  prefectureSource: "smartnews-smri/japan-topography s0010 (MLIT N03)",
  municipalityCount: fetched,
  missingMunicipalities: missing,
  missingCodes,
  maxRingPoints: MAX_RING_POINTS,
  regenerate: "npm run build:boundaries",
};

writeFileSync(join(OUT_DIR, "manifest.json"), JSON.stringify(manifest, null, 2));
console.log(`  ${fetched} municipalities (${missing} missing), max ${MAX_RING_POINTS} pts/ring`);
if (missingCodes.length) {
  console.log(`  missing lgCodes: ${missingCodes.join(", ")}`);
}
if (missing > 0) {
  process.exitCode = 1;
}
