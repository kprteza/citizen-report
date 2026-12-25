import { before, test } from "node:test";
import assert from "node:assert/strict";
import { loadPrefectureBoundaries } from "../../regions/boundaries";
import { prefectureFillRingMap } from "../../regions/boundaries/prefectureDisplay";
import { buildHeatPolygonParts } from "./heatMapPolygons";

before(() => loadPrefectureBoundaries());

test("macro heat is one dissolved region, not one polygon per prefecture", () => {
  const parts = buildHeatPolygonParts(
    [{ id: "kanto", layer: "macro", count: 132, color: "#f59e0b" }],
    "national",
  );
  assert.equal(parts.length, 1);
  assert.equal(parts[0]?.partId, "kanto");
  const largest = Math.max(...(parts[0]?.rings.map((ring) => ring.length) ?? [0]));
  assert.ok(largest > 30);
});

test("prefecture heat polygons share LOD rings with land fill", () => {
  const lod = "national" as const;
  const fill = prefectureFillRingMap(lod).get("tokyo");
  assert.ok(fill?.length);
  const parts = buildHeatPolygonParts(
    [{ id: "tokyo", layer: "prefecture", count: 3, color: "#3b82f6" }],
    lod,
  );
  assert.equal(parts.length, 1);
  assert.deepEqual(parts[0]?.rings, fill);
});