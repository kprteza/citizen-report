import { before, test } from "node:test";
import assert from "node:assert/strict";
import {
  HEAT_MESH_MAX_BYTES,
  HEAT_MESH_STROKE_MIN_DEG,
  heatCountApplyPlan,
  heatCountStateMap,
  heatCountsAreReady,
  heatFillFeatures,
  heatLayerFillMeshGeoJSON,
  heatLayerMeshGeoJSON,
} from "./heatMesh";
import type { GeoJsonFC } from "./maplibreGeo";
import { loadAllMunicipalityBoundaries, loadPrefectureBoundaries } from "./regions/boundaries";
import { MACRO_REGIONS } from "./regions/macroRegions";
import {
  buildCitizenMapStyle,
  evaluateHeatCountFill,
  HEAT_GEOJSON_MAXZOOM,
  HEAT_GEOJSON_TOLERANCE,
  heatCountFillExpression,
  MAP_LAND_COLOR,
  MAPLIBRE_SOURCE_IDS,
} from "./maplibreStyle";
import { COUNT_PENDING, ZERO_COUNT_COLOR } from "./mapDensity";

before(() => Promise.all([loadPrefectureBoundaries(), loadAllMunicipalityBoundaries()]));

test("nationwide municipality mesh uploads once under the idle GeoJSON budget", () => {
  const muni = heatLayerMeshGeoJSON("municipality");
  const pref = heatLayerMeshGeoJSON("prefecture");
  const macro = heatLayerMeshGeoJSON("macro");
  assert.ok(heatFillFeatures(muni).length >= 1800, String(heatFillFeatures(muni).length));
  assert.equal(heatFillFeatures(pref).length, 47);
  assert.equal(heatFillFeatures(macro).length, MACRO_REGIONS.length);
  const muniBytes = Buffer.byteLength(JSON.stringify(muni));
  assert.ok(muniBytes < HEAT_MESH_MAX_BYTES, `muni mesh ${muniBytes}`);
  const ome = heatFillFeatures(muni).find((f) => f.properties.code === "132055");
  assert.ok(ome);
  assert.equal(ome?.id, "132055");
  assert.equal(ome?.properties.layer, "municipality");
  assert.equal(ome?.properties.role, "fill");
});

function ringPointCount(feat: GeoJsonFC["features"][number]): number {
  const geom = feat.geometry;
  if (geom.type !== "MultiPolygon") return 0;
  const polys = geom.coordinates as [number, number][][][];
  let max = 0;
  for (const poly of polys) {
    for (const ring of poly) max = Math.max(max, ring.length);
  }
  return max;
}

test("rendered heat rings keep full Geoshape N03 vertices, not a 24-point stride", () => {
  const muni = heatLayerMeshGeoJSON("municipality");
  const pref = heatLayerMeshGeoJSON("prefecture");
  const macro = heatLayerMeshGeoJSON("macro");
  const ome = heatFillFeatures(muni).find((f) => f.properties.code === "132055");
  assert.ok(ome);
  assert.ok(ringPointCount(ome!) > 80, `Ōme ring ${ringPointCount(ome!)}`);
  const shizuoka = heatFillFeatures(pref).find((f) => f.properties.code === "shizuoka");
  assert.ok(shizuoka);
  assert.ok(ringPointCount(shizuoka!) > 400, `Shizuoka ring ${ringPointCount(shizuoka!)}`);
  const kanto = heatFillFeatures(macro).find((f) => f.properties.code === "kanto");
  assert.ok(kanto);
  assert.ok(ringPointCount(kanto!) > 400, `Kanto ring ${ringPointCount(kanto!)}`);
  let ringsOver24 = 0;
  for (const feat of heatFillFeatures(muni)) {
    if (ringPointCount(feat) > 24) ringsOver24 += 1;
  }
  assert.ok(ringsOver24 > 500, `smooth munis ${ringsOver24}`);
});

test("region strokes skip lake holes and sub-pixel islets", () => {
  const macro = heatLayerMeshGeoJSON("macro");
  const hokkaidoFill = heatFillFeatures(macro).find((f) => f.properties.code === "hokkaido");
  assert.ok(hokkaidoFill);
  const fillPolys = (hokkaidoFill!.geometry as GeoJSON.MultiPolygon).coordinates;
  const holeCount = fillPolys.reduce((n, poly) => n + Math.max(0, poly.length - 1), 0);
  assert.ok(holeCount >= 1, `Hokkaido lakes nested as holes, got ${holeCount}`);
  const stroke = macro.features.find((f) => f.properties.code === "hokkaido:stroke");
  assert.ok(stroke);
  assert.equal(stroke?.geometry.type, "MultiLineString");
  const lines = (stroke!.geometry as GeoJSON.MultiLineString).coordinates;
  assert.ok(lines.length >= 1);
  assert.ok(lines.length < 80, `Hokkaido stroke lines ${lines.length}`);
  for (const line of lines) {
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    for (const [x, y] of line) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    assert.ok(
      Math.max(maxX - minX, maxY - minY) >= HEAT_MESH_STROKE_MIN_DEG,
      "stroke ring below min span",
    );
  }
});

test("heat GeoJSON sources use zoom-aware tile simplification, not tolerance 0", () => {
  const style = buildCitizenMapStyle();
  const sources = style.sources as Record<
    string,
    { tolerance?: number; maxzoom?: number; promoteId?: string }
  >;
  for (const id of [
    MAPLIBRE_SOURCE_IDS.heat,
    MAPLIBRE_SOURCE_IDS.heatMacro,
    MAPLIBRE_SOURCE_IDS.heatPrefecture,
  ]) {
    assert.equal(sources[id]?.tolerance, HEAT_GEOJSON_TOLERANCE);
    assert.equal(sources[id]?.tolerance, 0.3);
    assert.equal(sources[id]?.maxzoom, HEAT_GEOJSON_MAXZOOM);
    assert.equal(sources[id]?.maxzoom, 18);
    assert.equal(sources[id]?.promoteId, "code");
  }
});

test("heat counts are a tiny feature-state map, not a new GeoJSON", () => {
  const counts = heatCountStateMap([
    { id: "132055", count: 9 },
    { id: "133051", count: 0 },
    { id: "pending", count: -1 },
  ]);
  assert.deepEqual(counts, { "132055": 9 });
  assert.ok(!("pending" in counts));
});

test("heat fill color reads feature-state count, not a baked GeoJSON color", () => {
  const expr = JSON.stringify(heatCountFillExpression());
  assert.match(expr, /feature-state/);
  assert.match(expr, /count/);
  assert.doesNotMatch(expr, /"get","color"/);
  assert.equal(MAPLIBRE_SOURCE_IDS.heat, "cr-heat-municipality");
});

test("loaded heat fill maps missing feature-state to zero-count green, not pending charcoal", () => {
  assert.equal(evaluateHeatCountFill(null, false), MAP_LAND_COLOR);
  assert.equal(evaluateHeatCountFill(null, false), "#232227");
  assert.equal(evaluateHeatCountFill(null, true), ZERO_COUNT_COLOR);
  assert.equal(evaluateHeatCountFill(null, true), "#86efac");
  assert.equal(evaluateHeatCountFill(5, true), "#16a34a");
  assert.equal(evaluateHeatCountFill(0, true), "#86efac");
  const pending = JSON.stringify(heatCountFillExpression(false));
  const loaded = JSON.stringify(heatCountFillExpression(true));
  assert.match(pending, /232227/);
  assert.doesNotMatch(loaded, /232227/);
  assert.match(loaded, /coalesce/);
  assert.match(loaded, /134,239,172/);
  assert.match(loaded, /22,163,74/);
});

test("mesh features promoteId code matches feature id on every heat source", () => {
  for (const layer of ["macro", "prefecture", "municipality"] as const) {
    const fc = heatLayerMeshGeoJSON(layer);
    assert.ok(fc.features.length > 0, layer);
    for (const feat of fc.features) {
      assert.equal(feat.properties.code, feat.id, `${layer} ${String(feat.id)}`);
    }
  }
});

test("removeFeatureState + replay-after-upload when counts arrive before the mesh", () => {
  assert.deepEqual(heatCountApplyPlan(false, true), {
    stash: true,
    clearSourceState: false,
    paintLoaded: false,
  });
  assert.deepEqual(heatCountApplyPlan(true, false), {
    stash: false,
    clearSourceState: false,
    paintLoaded: false,
  });
  assert.deepEqual(heatCountApplyPlan(true, true), {
    stash: false,
    clearSourceState: true,
    paintLoaded: true,
  });
  assert.equal(heatCountsAreReady([{ count: COUNT_PENDING }]), false);
  assert.equal(heatCountsAreReady([{ count: 0 }, { count: 5 }]), true);
});

test("fill-only bridge mesh halves payload size while full mesh keeps urban municipality strokes", () => {
  const full = heatLayerMeshGeoJSON("municipality");
  const fillOnly = heatLayerFillMeshGeoJSON("municipality");
  assert.ok(fillOnly.features.every((f) => f.properties.role === "fill"));
  const fullBytes = Buffer.byteLength(JSON.stringify(full));
  const fillBytes = Buffer.byteLength(JSON.stringify(fillOnly));
  assert.ok(fillBytes < fullBytes * 0.6, `fillOnly ${fillBytes} vs full ${fullBytes}`);
  const strokeIds = new Set(
    full.features.filter((f) => f.properties.role === "stroke").map((f) => f.id),
  );
  for (const code of ["131041", "131130", "131164", "131016"]) {
    assert.ok(strokeIds.has(`${code}:stroke`), `urban ward ${code} must keep municipality stroke`);
  }
});
