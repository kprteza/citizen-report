#!/usr/bin/env node
/**
 * Compact quantized TopoJSON of Japan: 9 regions, 47 prefectures, ~1,900
 * municipalities. Municipality polygons are the source; prefectures and
 * regions share those arcs via merge so shared borders have no gaps.
 *
 *   node packages/map/scripts/build-topojson.mjs
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "../../../mobile/package.json"),
);
const { topology } = require("topojson-server");
const { presimplify, simplify, quantile } = require("topojson-simplify");
const { mergeArcs } = require("topojson-client");

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const boundaries = path.join(root, "src/regions/boundaries");
const outFile = path.join(boundaries, "japan.topo.generated.json");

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

function shapeToGeometry(shape) {
  const rings = (shape.rings ?? []).map(closeRing).filter(Boolean);
  if (rings.length === 0 && shape.bbox) {
    return { type: "Polygon", coordinates: [bboxRing(shape.bbox)] };
  }
  if (rings.length === 0) return null;
  if (rings.length === 1) return { type: "Polygon", coordinates: rings };
  return { type: "MultiPolygon", coordinates: rings.map((ring) => [ring]) };
}

const muniFc = {
  type: "FeatureCollection",
  features: Object.entries(munis).flatMap(([id, shape]) => {
    const geometry = shapeToGeometry(shape);
    if (!geometry) return [];
    return [{ type: "Feature", id, properties: { id }, geometry }];
  }),
};

let topo = topology({ municipalities: muniFc });
topo = presimplify(topo);
const q = {
  q50: quantile(topo, 0.5),
  q80: quantile(topo, 0.8),
  q90: quantile(topo, 0.9),
  q95: quantile(topo, 0.95),
};
console.log("quantiles", q);
const minWeight = 6e-5;
topo = simplify(topo, minWeight);
const { feature } = require("topojson-client");
topo = topology({ municipalities: feature(topo, topo.objects.municipalities) }, 2500);

const muniGeoms = topo.objects.municipalities.geometries.filter((g) => g.arcs && g.arcs.length > 0);
topo.objects.municipalities.geometries = muniGeoms;

const geomsByPref = new Map();
for (const geom of muniGeoms) {
  const pref = muniToPref[geom.id];
  if (!pref) continue;
  const list = geomsByPref.get(pref) ?? [];
  list.push(geom);
  geomsByPref.set(pref, list);
}

topo.objects.prefectures = {
  type: "GeometryCollection",
  geometries: [...geomsByPref.entries()].flatMap(([id, geoms]) => {
    if (!geoms.length) return [];
    const merged = mergeArcs(topo, geoms);
    merged.id = id;
    return [merged];
  }),
};

topo.objects.regions = {
  type: "GeometryCollection",
  geometries: Object.entries(MACRO).flatMap(([id, prefCodes]) => {
    const geoms = prefCodes.flatMap((code) => geomsByPref.get(code) ?? []);
    if (!geoms.length) return [];
    const merged = mergeArcs(topo, geoms);
    merged.id = id;
    return [merged];
  }),
};

function stripProps(object) {
  for (const geom of object.geometries) {
    delete geom.properties;
  }
}
stripProps(topo.objects.municipalities);
stripProps(topo.objects.prefectures);
stripProps(topo.objects.regions);
delete topo.bbox;

const json = JSON.stringify(topo);
fs.writeFileSync(outFile, json);
const gz = zlib.gzipSync(json, { level: 9 });
console.log(
  JSON.stringify(
    {
      rawBytes: json.length,
      gzipBytes: gz.length,
      arcs: topo.arcs.length,
      regions: topo.objects.regions.geometries.length,
      prefectures: topo.objects.prefectures.geometries.length,
      municipalities: topo.objects.municipalities.geometries.length,
      minWeight,
      out: path.relative(root, outFile),
    },
    null,
    2,
  ),
);
