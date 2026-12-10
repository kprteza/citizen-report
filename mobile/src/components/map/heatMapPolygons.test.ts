import { test } from "node:test";
import assert from "node:assert/strict";
import { prefectureFillRingMap } from "../../regions/boundaries/prefectureDisplay";
import { buildHeatPolygonParts } from "./heatMapPolygons";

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