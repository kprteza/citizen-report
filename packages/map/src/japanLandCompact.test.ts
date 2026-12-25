import { test } from "node:test";
import assert from "node:assert/strict";
import {
  decodeJapanLandCompact,
  encodeJapanLandCompact,
  japanLandCompactSource,
  JAPAN_LAND_SIMPLIFY_DEG,
} from "./japanLandCompact";
import { japanLandFillRings } from "./regions/boundaries/prefectureDisplay";
import { japanLandGeoJSON } from "./maplibreGeo";

test("compact Japan land is far smaller than expanded GeoJSON and still covers the islands", () => {
  const full = JSON.stringify({
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {},
        geometry: {
          type: "MultiPolygon",
          coordinates: japanLandFillRings().map((ring) => [
            ring.map((p) => [p.longitude, p.latitude]),
          ]),
        },
      },
    ],
  });
  const pack = encodeJapanLandCompact();
  const compact = JSON.stringify(pack);
  assert.ok(full.length > 400_000, `expanded land ${full.length}`);
  assert.ok(compact.length < 160_000, `compact land ${compact.length}`);
  assert.ok(compact.length * 6 < full.length, "compact is at least 6× smaller");
  const rings = decodeJapanLandCompact(pack);
  assert.ok(rings.length >= 9);
  let minLat = 90;
  let maxLat = -90;
  let minLng = 180;
  let maxLng = -180;
  for (const ring of rings) {
    assert.ok(ring.length >= 4);
    for (const [lng, lat] of ring) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
    }
  }
  assert.ok(minLat < 31 && maxLat > 45, `lat ${minLat}..${maxLat}`);
  assert.ok(minLng < 130 && maxLng > 145, `lng ${minLng}..${maxLng}`);
  assert.ok(JAPAN_LAND_SIMPLIFY_DEG <= 0.01);
  const geo = japanLandGeoJSON();
  assert.equal(geo.features[0]?.geometry.type, "MultiPolygon");
  assert.match(japanLandCompactSource(), /__CR_LAND_PACK/);
});
