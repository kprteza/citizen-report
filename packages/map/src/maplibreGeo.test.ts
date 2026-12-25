import { test } from "node:test";
import assert from "node:assert/strict";
import { japanLandGeoJSON, heatPartsToGeoJSON, dotsToGeoJSON, EMPTY_FC } from "./maplibreGeo";
import { CLUSTER_DOT_COLOR } from "./basemap";

test("Japan land GeoJSON is lng/lat MultiPolygon covering Honshu", () => {
  const fc = japanLandGeoJSON();
  assert.ok(fc.features.length >= 1);
  const geom = fc.features[0]!.geometry;
  assert.equal(geom.type, "MultiPolygon");
  const rings = geom.coordinates as [number, number][][][];
  const first = rings[0]?.[0]?.[0];
  assert.ok(first);
  const [lng, lat] = first;
  assert.ok(lng > 120 && lng < 154, `lng ${lng}`);
  assert.ok(lat > 24 && lat < 46, `lat ${lat}`);
});

test("heat parts keep pending counts at zero fill opacity", () => {
  const fc = heatPartsToGeoJSON(
    [
      {
        cell: { id: "13", layer: "prefecture", count: -1, color: "#86efac" },
        rings: [
          [
            { latitude: 35.5, longitude: 139.4 },
            { latitude: 35.5, longitude: 139.9 },
            { latitude: 35.8, longitude: 139.9 },
            { latitude: 35.8, longitude: 139.4 },
          ],
        ],
      },
    ],
    1,
  );
  assert.equal(fc.features[0]?.properties.fillOpacity, 0);
  assert.equal(fc.features[0]?.properties.color, "rgba(134,239,172,0)");
});

test("municipality dots stay greyish-purple in GeoJSON properties", () => {
  assert.equal(CLUSTER_DOT_COLOR, "#7f759c");
  const fc = dotsToGeoJSON([
    { id: "a", latitude: 35.7, longitude: 139.7, radius: 6, kind: "cluster" },
    { id: "b", latitude: 35.71, longitude: 139.72, radius: 5.5, kind: "pin" },
  ]);
  assert.equal(fc.features.length, 2);
  assert.equal(fc.features[0]?.properties.kind, "cluster");
  assert.equal(EMPTY_FC.features.length, 0);
});
