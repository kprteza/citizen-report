/**
 * Downloads Japan administrative boundaries and writes compact JSON bundled in the app.
 * Shapes are static assets — the app does NOT fetch boundaries at runtime.
 *
 * Municipalities: Geoshape N03 (MLIT). JapanCityGeoJson per-city files drop
 * MultiPolygon parts, collapsing coastal cities to 2–3 points and leaving
 * pitch-black municipality-shaped holes. Geoshape keeps every island ring.
 * Prefectures: dataofjapan/land (shared vertices). Macro regions are the
 * union of those same rings, so neighboring borders stay one line.
 *
 * Run: npm run build:boundaries
 */
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(ROOT, "../packages/map/src/regions/boundaries");

/** Higher-resolution prefectures with shared border vertices (not the 4km s0001 set). */
const PREF_GEOJSON = "https://raw.githubusercontent.com/dataofjapan/land/master/japan.geojson";
const GEOSHAPE_BASE = "https://geoshape.ex.nii.ac.jp/city/geojson/latest";
const NIIYZ_BASE = "https://raw.githubusercontent.com/niiyz/JapanCityGeoJson/master/geojson";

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

/**
 * Municipality rings. Douglas–Peucker at ~30m keeps bays and ward corners.
 * The old 120-point uniform decimation turned those corners into long chords.
 */
const MUNI_MAX_RING_POINTS = 1600;
const MUNI_RING_EPSILON = 0.00018;
/** Prefecture rings — keep the source resolution. Do not decimate. */
const PREF_MAX_RING_POINTS = 0;
const PREF_RING_EPSILON = 0;
const FETCH_CONCURRENCY = 24;

function round(n) {
  return Math.round(n * 1e6) / 1e6;
}

function perpDistance2d(p, a, b) {
  const x = p[1];
  const y = p[0];
  const x1 = a[1];
  const y1 = a[0];
  const x2 = b[1];
  const y2 = b[0];
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (dx === 0 && dy === 0) return Math.hypot(x - x1, y - y1);
  const t = ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy);
  const c = Math.max(0, Math.min(1, t));
  return Math.hypot(x - (x1 + c * dx), y - (y1 + c * dy));
}

function simplifyRing(ring, epsilon) {
  if (epsilon <= 0 || ring.length <= 3) return ring;
  let dmax = 0;
  let index = 0;
  const end = ring.length - 1;
  for (let i = 1; i < end; i++) {
    const d = perpDistance2d(ring[i], ring[0], ring[end]);
    if (d > dmax) {
      index = i;
      dmax = d;
    }
  }
  if (dmax > epsilon) {
    const left = simplifyRing(ring.slice(0, index + 1), epsilon);
    const right = simplifyRing(ring.slice(index), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [ring[0], ring[end]];
}

function decimateRing(ring, maxPoints) {
  if (!maxPoints || ring.length <= maxPoints) return ring;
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

function uniquePointCount(ring) {
  const seen = new Set();
  for (const [lat, lng] of ring) seen.add(`${lat},${lng}`);
  return seen.size;
}

function compactRing(lngLatRing, maxPoints = MUNI_MAX_RING_POINTS, epsilon = 0) {
  const original = lngLatRing.map(([lng, lat]) => [round(lat), round(lng)]);
  if (uniquePointCount(original) < 4) return null;
  let ring = original;
  if (epsilon > 0) ring = simplifyRing(ring, epsilon);
  ring = decimateRing(ring, maxPoints);
  if (uniquePointCount(ring) < 6 && uniquePointCount(original) >= 6) {
    ring = decimateRing(original, maxPoints);
  }
  return uniquePointCount(ring) >= 4 ? ring : null;
}

function ringsFromGeometry(
  geometry,
  maxPoints = MUNI_MAX_RING_POINTS,
  epsilon = MUNI_RING_EPSILON,
) {
  const rings = [];
  if (!geometry) return rings;
  if (geometry.type === "Polygon") {
    const ring = compactRing(geometry.coordinates[0], maxPoints, epsilon);
    if (ring) rings.push(ring);
  } else if (geometry.type === "MultiPolygon") {
    for (const poly of geometry.coordinates) {
      const ring = compactRing(poly[0], maxPoints, epsilon);
      if (ring) rings.push(ring);
    }
  } else if (geometry.type === "GeometryCollection") {
    for (const child of geometry.geometries ?? []) {
      rings.push(...ringsFromGeometry(child, maxPoints, epsilon));
    }
  }
  return rings;
}

function ringsFromGeoJson(geo) {
  if (!geo) return [];
  const features =
    geo.type === "FeatureCollection"
      ? geo.features ?? []
      : geo.type === "Feature" || geo.geometry
        ? [geo]
        : [];
  const rings = [];
  for (const feature of features) {
    rings.push(...ringsFromGeometry(feature.geometry ?? feature));
  }
  return rings;
}

function ringArea(ring) {
  let area = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    area += ring[j][1] * ring[i][0] - ring[i][1] * ring[j][0];
  }
  return Math.abs(area) / 2;
}

/** Drop islet specks that blow up snap intersections; keep every real land ring. */
function pruneTinyIslands(rings) {
  if (rings.length <= 1) return rings;
  const minArea = 1e-9;
  const kept = rings.filter((ring) => ringArea(ring) >= minArea);
  if (kept.length) return kept;
  return [
    rings.reduce((best, ring) => (ringArea(ring) > ringArea(best) ? ring : best)),
  ];
}

function shapeFromRings(rings) {
  const usable = pruneTinyIslands(rings.filter((ring) => ring && uniquePointCount(ring) >= 4));
  const main = usable[0] ?? [];
  let lat = 0;
  let lng = 0;
  for (const [la, ln] of main) {
    lat += la;
    lng += ln;
  }
  const label = main.length ? [round(lat / main.length), round(lng / main.length)] : [0, 0];
  const bbox = usable.length ? mergeBboxes(usable.map(bboxFromRing)) : [0, 0, 0, 0];
  return { rings: usable, label, bbox };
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
  readFileSync(join(ROOT, "../packages/map/src/regions/municipalities.generated.json"), "utf8"),
);

mkdirSync(OUT_DIR, { recursive: true });

console.log("Prefecture boundaries…");
const prefCollection = await fetchJson(PREF_GEOJSON);
const prefectureOut = {};
for (const feature of prefCollection.features) {
  const nameJa = feature.properties?.nam_ja ?? feature.properties?.N03_001;
  const pref = PREFECTURES.find((p) => p.nameJa === nameJa);
  if (!pref) continue;
  prefectureOut[pref.code] = shapeFromRings(
    ringsFromGeometry(feature.geometry, PREF_MAX_RING_POINTS, PREF_RING_EPSILON),
  );
}
writeFileSync(join(OUT_DIR, "prefectures.generated.json"), JSON.stringify(prefectureOut));
const prefBboxes = Object.fromEntries(
  Object.entries(prefectureOut).map(([code, shape]) => [code, shape.bbox]),
);
writeFileSync(join(OUT_DIR, "prefectureBboxes.generated.json"), JSON.stringify(prefBboxes));
console.log(`  ${Object.keys(prefectureOut).length} prefectures`);

console.log("Prefecture display LOD + border linework…");
await import("./build-prefecture-display.mjs");

if (process.env.CITIZEN_BUILD_PREF_ONLY === "1") {
  console.log("Prefecture-only build complete.");
  process.exit(0);
}

/** Designated cities (政令市) — GeoJSON is ward-level; merge wards into one shape. */
const MULTI_WARD_PREFIXES = {
  141003: ["1410", "1411"],
  271004: ["2710", "2711", "2712"],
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

function geoshapeUrl(n03) {
  return `${GEOSHAPE_BASE}/${n03}.geojson`;
}

function catalogHasChildWards(entry) {
  if (!entry.nameJa?.endsWith("市")) return false;
  const city = entry.nameJa;
  return catalog.some(
    (other) =>
      other.lgCode !== entry.lgCode &&
      other.nameJa.startsWith(city) &&
      other.nameJa.includes("区"),
  );
}

async function fetchMergedWards(entry) {
  const allRings = [];
  const seen = new Set();
  for (const prefix4 of wardPrefixesFor(entry)) {
    for (const candidate of n03CandidatesForPrefix(prefix4)) {
      if (seen.has(candidate)) continue;
      seen.add(candidate);
      try {
        const geo = await fetchJson(geoshapeUrl(candidate));
        allRings.push(...ringsFromGeoJson(geo));
      } catch {
        /* ward file not present */
      }
    }
  }
  if (!allRings.length) throw new Error(`no boundary for ${entry.lgCode}`);
  return shapeFromRings(allRings);
}

async function fetchMunicipalityShape(entry) {
  const n03 = entry.lgCode.slice(0, 5);
  try {
    const geo = await fetchJson(geoshapeUrl(n03));
    const rings = ringsFromGeoJson(geo);
    if (!rings.length) throw new Error("no geometry");
    return shapeFromRings(rings);
  } catch {
    if (catalogHasChildWards(entry)) return null;
    return fetchMergedWards(entry);
  }
}

async function fetchUndecidedLand(municipalityOut, byPrefecture) {
  const added = [];
  await mapPool(PREFECTURES, FETCH_CONCURRENCY, async (pref) => {
    try {
      const geo = await fetchJson(`${NIIYZ_BASE}/${pref.num}/UNDECIDED_LAND.json`);
      const rings = ringsFromGeoJson(geo);
      if (!rings.length) return;
      const id = `u:${pref.code}`;
      municipalityOut[id] = shapeFromRings(rings);
      byPrefecture[pref.code].push(id);
      added.push(id);
    } catch {
      /* most prefectures have no 所属未定地 file */
    }
  });
  return added;
}

console.log("Municipality boundaries (Geoshape N03)…");
const byPrefecture = Object.fromEntries(PREFECTURES.map((p) => [p.code, []]));
const municipalityOut = {};
let fetched = 0;
let missing = 0;
let skippedParents = 0;
const missingCodes = [];

await mapPool(catalog, FETCH_CONCURRENCY, async (entry) => {
  try {
    const shape = await fetchMunicipalityShape(entry);
    if (!shape) {
      skippedParents++;
      return;
    }
    municipalityOut[entry.lgCode] = shape;
    byPrefecture[entry.prefectureCode].push(entry.lgCode);
    fetched++;
  } catch {
    missing++;
    missingCodes.push(entry.lgCode);
  }
});

const undecided = await fetchUndecidedLand(municipalityOut, byPrefecture);
console.log(`  ${undecided.length} 所属未定地 prefecture files`);

writeFileSync(join(OUT_DIR, "municipalities.generated.json"), JSON.stringify(municipalityOut));
writeFileSync(
  join(OUT_DIR, "municipalities-by-prefecture.generated.json"),
  JSON.stringify(byPrefecture),
);

const manifest = {
  bundledInApp: true,
  municipalitySource: "geoshape.ex.nii.ac.jp city geojson/latest (MLIT N03)",
  prefectureSource: "dataofjapan/land japan.geojson (shared prefecture borders)",
  municipalityCount: fetched,
  missingMunicipalities: missing,
  missingCodes,
  skippedDesignatedCityParents: skippedParents,
  undecidedLand: undecided,
  muniMaxRingPoints: MUNI_MAX_RING_POINTS,
  prefMaxRingPoints: PREF_MAX_RING_POINTS,
  prefectureGeojson: "s0001",
  regenerate: "npm run build:boundaries",
};

writeFileSync(join(OUT_DIR, "manifest.json"), JSON.stringify(manifest, null, 2));
console.log(
  `  ${fetched} municipalities (${missing} missing), max ${MUNI_MAX_RING_POINTS} pts/ring`,
);
if (missingCodes.length) {
  console.log(`  missing lgCodes: ${missingCodes.join(", ")}`);
}
if (missing > 0) {
  process.exitCode = 1;
}
