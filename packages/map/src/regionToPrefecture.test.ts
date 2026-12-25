import { before, test } from "node:test";
import assert from "node:assert/strict";
import { japanFillZoom, japanFitCenter, mercatorX, mercatorY } from "./lock";
import { resolveMapTier, type MapTierState } from "./mapTier";
import type { MapRegionView } from "./mapView";
import { loadPrefectureBoundaries } from "./regions/boundaries";
import { COVERAGE_ENTER, samplePrefectureCoverage, sampleRegionCoverage } from "./viewportCoverage";

before(() => loadPrefectureBoundaries());

const MACRO: MapTierState = { heat: "macro", pins: false };
const PREFECTURE: MapTierState = { heat: "prefecture", pins: false };

/** Portrait phone map used by Expo Go / the dashboard (412×822 content). */
const PHONE = { width: 412, height: 822 };

function latFromMercatorY(y: number): number {
  return (180 / Math.PI) * (2 * Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) - Math.PI / 2);
}

/** Leaflet camera → MapRegionView, matching ReportMap's onViewChange. */
function leafletView(
  latitude: number,
  longitude: number,
  zoom: number,
  width = PHONE.width,
  height = PHONE.height,
): MapRegionView {
  const scale = 256 * 2 ** zoom;
  const cx = mercatorX(longitude) * scale;
  const cy = mercatorY(latitude) * scale;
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

/**
 * The three Expo Go cameras from the "expect prefectures" screenshots:
 * Tohoku spanning the phone, Kanto filling ~60%, Chubu filling ~65%.
 */
const tohokuPhone = leafletView(38.7, 140.7, 7.4);
const kantoPhone = leafletView(36.05, 139.75, 7.9);
const chubuPhone = leafletView(35.9, 137.6, 7.5);

const nationalView: MapRegionView = {
  latitude: 36.2,
  longitude: 139.5,
  latitudeDelta: 22.6256,
  longitudeDelta: 18.1055,
};

function assertPrefecture(name: string, view: MapRegionView) {
  const region = sampleRegionCoverage(view);
  const pref = samplePrefectureCoverage(view);
  const fromMacro = resolveMapTier(MACRO, view);
  const fromPref = resolveMapTier(PREFECTURE, view);
  assert.ok(
    region.value >= COVERAGE_ENTER,
    `${name} region footprint ${region.value.toFixed(3)} should be >= ${COVERAGE_ENTER}`,
  );
  assert.equal(fromMacro.heat, "prefecture", `${name} from region tier`);
  assert.equal(fromPref.heat, "prefecture", `${name} stays prefecture (not municipality yet)`);
  assert.ok(
    pref.value < COVERAGE_ENTER,
    `${name} should not skip to municipality (prefecture footprint ${pref.value.toFixed(3)})`,
  );
}

test("portrait Tohoku camera that spans the phone opens prefectures", () => {
  assertPrefecture("tohoku", tohokuPhone);
});

test("portrait Kanto camera that fills ~60% of the phone opens prefectures", () => {
  assertPrefecture("kanto", kantoPhone);
});

test("portrait Chubu camera that fills ~65% of the phone opens prefectures", () => {
  assertPrefecture("chubu", chubuPhone);
});

test("national camera stays on region even with Hokkaido's wide bbox", () => {
  const region = sampleRegionCoverage(nationalView);
  assert.ok(region.value < COVERAGE_ENTER, `national region footprint ${region.value.toFixed(3)}`);
  assert.equal(resolveMapTier(MACRO, nationalView).heat, "macro");
  assert.equal(resolveMapTier(PREFECTURE, nationalView).heat, "macro");
});

test("phone min-zoom and zoom-5 national views stay on region, not prefecture", () => {
  const center = japanFitCenter();
  const minZ = japanFillZoom(PHONE.width, PHONE.height);
  const minZoom = leafletView(center.latitude, center.longitude, minZ);
  const zoom5 = leafletView(36.2, 139.5, 5);
  for (const [name, view] of [
    ["minZoom", minZoom],
    ["zoom5", zoom5],
  ] as const) {
    const region = sampleRegionCoverage(view);
    assert.ok(
      region.value < COVERAGE_ENTER,
      `${name} region footprint ${region.value.toFixed(3)} should stay under ${COVERAGE_ENTER}`,
    );
    assert.equal(resolveMapTier(MACRO, view).heat, "macro", `${name} from region`);
    assert.equal(
      resolveMapTier(PREFECTURE, view).heat,
      "macro",
      `${name} zoom-out from prefecture`,
    );
  }
});
