import { before, test } from "node:test";
import assert from "node:assert/strict";
import { mapLayerState } from "./mapLayerState";
import { loadMunicipalitiesForPrefectures, loadPrefectureBoundaries } from "./regions/boundaries";
import type { MapRegionView } from "./mapView";

before(() =>
  Promise.all([
    loadPrefectureBoundaries(),
    loadMunicipalitiesForPrefectures(["tokyo", "saitama", "kanagawa"]),
  ]),
);

const nationalView: MapRegionView = {
  latitude: 36.2,
  longitude: 139.5,
  latitudeDelta: 22.6256,
  longitudeDelta: 18.1055,
};
const prefectureView: MapRegionView = {
  latitude: 36.026,
  longitude: 139.75,
  latitudeDelta: 3.9124,
  longitudeDelta: 2.4256,
};
const municipalityView: MapRegionView = {
  latitude: 35.68,
  longitude: 139.7,
  latitudeDelta: 0.357,
  longitudeDelta: 0.2829,
};
const pinView: MapRegionView = {
  latitude: 35.69,
  longitude: 139.7,
  latitudeDelta: 0.02,
  longitudeDelta: 0.02,
};

test("mapLayerState is a pure function of the camera", () => {
  const a = mapLayerState(nationalView);
  const b = mapLayerState(nationalView);
  assert.deepEqual(a, b);
  assert.equal(a.heat, "macro");
  assert.equal(a.street, false);
  assert.equal(a.heatCanvas, true);
  assert.equal(a.backdrop, true);
  assert.equal(a.heatOpacity, 1);
  assert.equal(a.streetOpacity, 0);
  assert.equal(a.overlayMarkers, false);
  assert.equal(a.issueIcons, false);
});

test("prefecture sheet keeps heat canvas and hides street/dots", () => {
  const s = mapLayerState(prefectureView);
  assert.equal(s.heat, "prefecture");
  assert.equal(s.street, false);
  assert.equal(s.overlayDots, false);
  assert.equal(s.issueIcons, false);
  assert.equal(s.heatCanvas, true);
});

test("municipality sheet shows overlay dots, not street icons", () => {
  const s = mapLayerState(municipalityView);
  assert.equal(s.heat, "municipality");
  assert.equal(s.street, false);
  assert.equal(s.overlayMarkers, true);
  assert.equal(s.overlayDots, true);
  assert.equal(s.issueIcons, false);
  assert.equal(s.heatCanvas, true);
  assert.equal(s.streetOpacity, 0);
});

test("street sheet fades heat out and issue icons in together", () => {
  const s = mapLayerState(pinView);
  assert.equal(s.heat, "municipality");
  assert.equal(s.street, true);
  assert.equal(s.heatCanvas, false);
  assert.equal(s.issueIcons, true);
  assert.equal(s.overlayDots, false);
  assert.equal(s.overlayMarkers, true);
  assert.equal(s.heatOpacity, 0);
  assert.equal(s.streetOpacity, 1);
});
