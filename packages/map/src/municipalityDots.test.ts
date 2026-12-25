import { before, test } from "node:test";
import assert from "node:assert/strict";
import { REPORT_CLUSTER_MAX_ZOOM, REPORT_CLUSTER_RADIUS } from "./basemap";
import { MAPLIBRE_WORLD_PX, mercatorX, mercatorY } from "./lock";
import { mapLayerState } from "./mapLayerState";
import { loadAllMunicipalityBoundaries, loadPrefectureBoundaries } from "./regions/boundaries";
import { getCity } from "./regions/cities";
import { reportDotsFromMarkers } from "./municipalityDots";

before(() => Promise.all([loadPrefectureBoundaries(), loadAllMunicipalityBoundaries()]));

function latFromMercatorY(y: number): number {
  return (180 / Math.PI) * (2 * Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) - Math.PI / 2);
}

function mapLibreView(lat: number, lng: number, zoom: number, width = 412, height = 915) {
  const scale = MAPLIBRE_WORLD_PX * 2 ** zoom;
  const cx = mercatorX(lng) * scale;
  const cy = mercatorY(lat) * scale;
  const west = ((cx - width / 2) / scale - 0.5) * 360;
  const east = ((cx + width / 2) / scale - 0.5) * 360;
  const north = latFromMercatorY((cy - height / 2) / scale);
  const south = latFromMercatorY((cy + height / 2) / scale);
  return {
    latitude: (north + south) / 2,
    longitude: (west + east) / 2,
    latitudeDelta: north - south,
    longitudeDelta: east - west,
  };
}

test("overlay dots sit on report coordinates, not municipality centroids", () => {
  const hinode = getCity("133051");
  const ome = getCity("132055");
  assert.ok(hinode && ome);
  const hinodeReport = {
    id: "r-hinode",
    latitude: hinode.latitude + 0.012,
    longitude: hinode.longitude - 0.008,
  };
  const omeReport = {
    id: "r-ome",
    latitude: ome.latitude - 0.018,
    longitude: ome.longitude + 0.011,
  };
  const fc = reportDotsFromMarkers([hinodeReport, omeReport]);
  assert.equal(fc.features.length, 2);
  const hinodeDot = fc.features.find((f) => f.properties.id === "r-hinode");
  const omeDot = fc.features.find((f) => f.properties.id === "r-ome");
  assert.ok(hinodeDot && omeDot);
  const hinodeAt = hinodeDot.geometry.coordinates as [number, number];
  const omeAt = omeDot.geometry.coordinates as [number, number];
  assert.equal(hinodeAt[0], hinodeReport.longitude);
  assert.equal(hinodeAt[1], hinodeReport.latitude);
  assert.equal(omeAt[0], omeReport.longitude);
  assert.equal(omeAt[1], omeReport.latitude);
  assert.ok(Math.abs(hinodeAt[1] - hinode.latitude) > 0.01);
  assert.ok(Math.abs(omeAt[1] - ome.latitude) > 0.01);
});

test("dot clusters finish splitting into individual dots before street view activates", () => {
  const unclusteredZoom = REPORT_CLUSTER_MAX_ZOOM + 1;
  assert.ok(REPORT_CLUSTER_RADIUS <= 24, `tight radius ${REPORT_CLUSTER_RADIUS}`);
  const urbanChecks: Array<[string, number, number]> = [
    ["Shinjuku", 35.6938, 139.7034],
    ["Shibuya", 35.6619, 139.7041],
    ["Ome", 35.788, 139.2758],
    ["Hachioji", 35.6664, 139.316],
    ["Osaka Kita", 34.7055, 135.4983],
    ["Sapporo Chuo", 43.0555, 141.341],
  ];
  for (const [name, lat, lng] of urbanChecks) {
    const state = mapLayerState(mapLibreView(lat, lng, unclusteredZoom, 412, 915));
    assert.equal(
      state.heat,
      "municipality",
      `${name} should be in municipality tier at z${unclusteredZoom}`,
    );
    assert.equal(
      state.street,
      false,
      `${name} must uncluster dots at z${unclusteredZoom} before entering street view`,
    );
  }
});
