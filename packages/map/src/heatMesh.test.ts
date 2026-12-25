import { before, test } from "node:test";
import assert from "node:assert/strict";
import {
  HEAT_MESH_MAX_BYTES,
  heatCountStateMap,
  heatLayerMeshGeoJSON,
} from "./heatMesh";
import { loadAllMunicipalityBoundaries, loadPrefectureBoundaries } from "./regions/boundaries";
import { MACRO_REGIONS } from "./regions/macroRegions";
import { heatCountFillExpression, MAPLIBRE_SOURCE_IDS } from "./maplibreStyle";

before(() => Promise.all([loadPrefectureBoundaries(), loadAllMunicipalityBoundaries()]));

test("nationwide municipality mesh uploads once under the idle GeoJSON budget", () => {
  const muni = heatLayerMeshGeoJSON("municipality");
  const pref = heatLayerMeshGeoJSON("prefecture");
  const macro = heatLayerMeshGeoJSON("macro");
  assert.ok(muni.features.length >= 1800, String(muni.features.length));
  assert.equal(pref.features.length, 47);
  assert.equal(macro.features.length, MACRO_REGIONS.length);
  const muniBytes = Buffer.byteLength(JSON.stringify(muni));
  assert.ok(muniBytes < HEAT_MESH_MAX_BYTES, `muni mesh ${muniBytes}`);
  const ome = muni.features.find((f) => f.properties.code === "132055");
  assert.ok(ome);
  assert.equal(ome?.id, "132055");
  assert.equal(ome?.properties.layer, "municipality");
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
