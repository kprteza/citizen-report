#!/usr/bin/env node
/**
 * Compact quantized TopoJSON of Japan: 9 regions, 47 prefectures, ~1,900
 * municipalities.
 *
 * mapshaper snaps shared vertices, fills sub-km² slivers, simplifies with
 * weighted Visvalingam (keep-shapes), then dissolves prefectures/regions so
 * leftover interior arcs cannot become evenodd holes. Quantization is 1e5
 * (~25 m), not the ~1 km grid that stair-stepped municipality coasts.
 *
 *   node packages/map/scripts/build-topojson.mjs
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "../../../mobile/package.json"),
);
const { feature } = require("topojson-client");

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const boundaries = path.join(root, "src/regions/boundaries");
const outFile = path.join(boundaries, "japan.topo.generated.json");

const QUANTIZATION = 1e5;
const SIMPLIFY_PERCENT = "18%";
const SNAP_DEG = 0.00006;

const munis = JSON.parse(
  fs.readFileSync(path.join(boundaries, "municipalities.generated.json"), "utf8"),
);
const byPref = JSON.parse(
  fs.readFileSync(path.join(boundaries, "municipalities-by-prefecture.generated.json"), "utf8"),
);

const MACRO = {
  hokkaido: ["hokkaido"],
  tohoku: ["aomori", "iwate", "miyagi", "akita", "yamagata", "fukushima"],
  kanto: ["ibaraki", "tochigi", "gunma", "saitama", "chiba", "tokyo", "kanagawa"],
  chubu: [
    "niigata",
    "toyama",
    "ishikawa",
    "fukui",
    "yamanashi",
    "nagano",
    "gifu",
    "shizuoka",
    "aichi",
  ],
  kansai: ["mie", "shiga", "kyoto", "osaka", "hyogo", "nara", "wakayama"],
  chugoku: ["tottori", "shimane", "okayama", "hiroshima", "yamaguchi"],
  shikoku: ["tokushima", "kagawa", "ehime", "kochi"],
  kyushu: ["fukuoka", "saga", "nagasaki", "kumamoto", "oita", "miyazaki", "kagoshima"],
  okinawa: ["okinawa"],
};

const prefToRegion = {};
for (const [region, prefs] of Object.entries(MACRO)) {
  for (const pref of prefs) prefToRegion[pref] = region;
}
const muniToPref = {};
for (const [pref, codes] of Object.entries(byPref)) {
  for (const code of codes) muniToPref[code] = pref;
}

function closeRing(ring) {
  if (ring.length < 3) return null;
  const pts = ring.map(([lat, lng]) => [lng, lat]);
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) pts.push([first[0], first[1]]);
  return pts;
}

function bboxRing(bbox) {
  const [minLat, minLng, maxLat, maxLng] = bbox;
  const padLat = Math.max((maxLat - minLat) * 0.02, 0.008);
  const padLng = Math.max((maxLng - minLng) * 0.02, 0.008);
  const south = minLat - padLat;
  const north = maxLat + padLat;
  const west = minLng - padLng;
  const east = maxLng + padLng;
  return [
    [west, south],
    [east, south],
    [east, north],
    [west, north],
    [west, south],
  ];
}

function shapeToLngLatRings(shape) {
  const rings = (shape.rings ?? []).map(closeRing).filter(Boolean);
  if (rings.length) return rings;
  if (shape.bbox) return [bboxRing(shape.bbox)];
  return [];
}

const features = Object.entries(munis).flatMap(([id, shape]) => {
  const rings = shapeToLngLatRings(shape);
  if (!rings.length) return [];
  const geometry =
    rings.length === 1
      ? { type: "Polygon", coordinates: rings }
      : { type: "MultiPolygon", coordinates: rings.map((ring) => [ring]) };
  const prefecture = muniToPref[id] ?? "";
  return [
    {
      type: "Feature",
      properties: { id, prefecture, region: prefToRegion[prefecture] ?? "" },
      geometry,
    },
  ];
});

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cr-topo-"));
const inFile = path.join(tmp, "munis.geojson");
const topoFile = path.join(tmp, "japan.topo.json");
fs.writeFileSync(inFile, JSON.stringify({ type: "FeatureCollection", features }));

execFileSync(
  "npx",
  [
    "--yes",
    "mapshaper",
    inFile,
    "name=municipalities",
    "-snap",
    `interval=${SNAP_DEG}`,
    "fix-geometry",
    "-simplify",
    "weighted",
    SIMPLIFY_PERCENT,
    "keep-shapes",
    "-dissolve",
    "prefecture",
    "+",
    "name=prefectures",
    "-each",
    "id = prefecture",
    "target=prefectures",
    "-clean",
    "gap-fill-area=2e-7",
    "rewind",
    "target=prefectures",
    "-dissolve",
    "region",
    "+",
    "name=regions",
    "target=municipalities",
    "-each",
    "id = region",
    "target=regions",
    "-clean",
    "gap-fill-area=2e-7",
    "rewind",
    "target=regions",
    "-o",
    "format=topojson",
    `quantization=${QUANTIZATION}`,
    "id-field=id",
    "target=municipalities,prefectures,regions",
    topoFile,
  ],
  { stdio: "inherit", cwd: path.join(root, "../..") },
);

const topo = JSON.parse(fs.readFileSync(topoFile, "utf8"));
if (!topo.objects?.municipalities || !topo.objects?.prefectures || !topo.objects?.regions) {
  throw new Error(`mapshaper objects missing: ${Object.keys(topo.objects ?? {}).join(",")}`);
}

function quantizeRing(ring, transform) {
  const [sx, sy] = transform.scale;
  const [tx, ty] = transform.translate;
  const deltas = [];
  let x = 0;
  let y = 0;
  for (const [lng, lat] of ring) {
    const qx = Math.round((lng - tx) / sx);
    const qy = Math.round((lat - ty) / sy);
    deltas.push([qx - x, qy - y]);
    x = qx;
    y = qy;
  }
  return deltas;
}

function restoreGeometry(geom, rings) {
  geom.type = rings.length === 1 ? "Polygon" : "MultiPolygon";
  geom.arcs =
    rings.length === 1
      ? [[topo.arcs.length]]
      : rings.map((ring) => {
          const idx = topo.arcs.length;
          topo.arcs.push(quantizeRing(ring, topo.transform));
          return [idx];
        });
  if (rings.length === 1) topo.arcs.push(quantizeRing(rings[0], topo.transform));
}

let restored = 0;
for (const geom of topo.objects.municipalities.geometries) {
  if (geom.type && geom.arcs?.length) continue;
  const rings = geom.id && munis[geom.id] ? shapeToLngLatRings(munis[geom.id]) : [];
  if (!rings.length || !topo.transform) continue;
  restoreGeometry(geom, rings);
  restored += 1;
}

const haveIds = new Set(topo.objects.municipalities.geometries.map((g) => g.id));
for (const [id, shape] of Object.entries(munis)) {
  if (haveIds.has(id)) continue;
  const rings = shapeToLngLatRings(shape);
  if (!rings.length || !topo.transform) continue;
  const geom = { type: "", id, arcs: [] };
  restoreGeometry(geom, rings);
  topo.objects.municipalities.geometries.push(geom);
  restored += 1;
}

for (const object of Object.values(topo.objects)) {
  for (const geom of object.geometries) delete geom.properties;
}
delete topo.bbox;

function dropClose(ring) {
  if (
    ring.length > 1 &&
    ring[0][0] === ring[ring.length - 1][0] &&
    ring[0][1] === ring[ring.length - 1][1]
  ) {
    return ring.slice(0, -1);
  }
  return ring;
}

function properIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
  const den = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
  if (den === 0) return false;
  const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / den;
  const u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / den;
  return t > 1e-9 && t < 1 - 1e-9 && u > 1e-9 && u < 1 - 1e-9;
}

function giantSelfIntersection(ring) {
  const pts = dropClose(ring);
  const n = pts.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    for (let j = i + 3; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = pts[j];
      const d = pts[(j + 1) % n];
      if (!properIntersect(a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1])) continue;
      const span = Math.hypot(a[0] - c[0], a[1] - c[1]);
      if (span > 0.05) return true;
    }
  }
  return false;
}

const broken = [];
for (const kind of ["regions", "prefectures"]) {
  const fc = feature(topo, topo.objects[kind]);
  for (const feat of fc.features) {
    if (!feat.geometry) {
      broken.push(`${kind}:${feat.id}:empty`);
      continue;
    }
    const rings =
      feat.geometry.type === "Polygon"
        ? [feat.geometry.coordinates[0]]
        : feat.geometry.coordinates.map((poly) => poly[0]);
    const largest = rings.reduce((best, ring) => (ring.length > best.length ? ring : best), rings[0] ?? []);
    if (largest && giantSelfIntersection(largest)) broken.push(`${kind}:${feat.id}`);
  }
}
if (broken.length) {
  throw new Error(`giant self-intersecting rings: ${broken.join(", ")}`);
}

const scale = topo.transform?.scale ?? [0, 0];
const meters = [scale[0] * 111_320, scale[1] * 110_540];
if (meters[0] > 120 || meters[1] > 120) {
  throw new Error(`quantization too coarse: ${JSON.stringify({ scale, meters })}`);
}

const muniCount = topo.objects.municipalities.geometries.filter((g) => g.type && g.arcs?.length).length;
if (topo.objects.regions.geometries.length !== 9) throw new Error("expected 9 regions");
if (topo.objects.prefectures.geometries.length !== 47) throw new Error("expected 47 prefectures");
if (muniCount < 1850) throw new Error(`expected ~1,890 municipalities, got ${muniCount}`);

const json = JSON.stringify(topo);
fs.writeFileSync(outFile, json);
fs.rmSync(tmp, { recursive: true, force: true });
const gz = zlib.gzipSync(json, { level: 9 });
console.log(
  JSON.stringify(
    {
      rawBytes: json.length,
      gzipBytes: gz.length,
      arcs: topo.arcs.length,
      regions: topo.objects.regions.geometries.length,
      prefectures: topo.objects.prefectures.geometries.length,
      municipalities: muniCount,
      restoredMunicipalities: restored,
      quantization: QUANTIZATION,
      simplify: SIMPLIFY_PERCENT,
      lngMeters: Math.round(meters[0] * 10) / 10,
      latMeters: Math.round(meters[1] * 10) / 10,
      out: path.relative(root, outFile),
    },
    null,
    2,
  ),
);
