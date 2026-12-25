import { test } from "node:test";
import assert from "node:assert/strict";
import {
  freezeHeatSheetOnPan,
  liveHeatSheet,
} from "../../../../packages/map/src/liveTierStandalone";
import { loadPrefectureBoundaries } from "../../../../packages/map/src/regions/boundaries";
import {
  clampMapRegion,
  JAPAN_MAX_ZOOM_OUT,
  JAPAN_NATIONAL_CENTER,
  JAPAN_VIEW_PADDING,
  mapRegionNeedsSnap,
  mapRegionsEqual,
  regionExceedsJapanZoomLimit,
  japanNativeMinZoomLevel,
  outsideJapanMaskLeafletRings,
  outsideJapanMaskRings,
  USER_LOCATION_DELTA,
  viewForUserLocation,
} from "./japanMapLimits";

test("national max zoom uses landmass padding", () => {
  const landLatSpan = 46.2 - 24.0;
  const landLngSpan = 154.5 - 122.0;
  assert.ok(Math.abs(JAPAN_MAX_ZOOM_OUT.latitudeDelta - landLatSpan * JAPAN_VIEW_PADDING) < 0.01);
  assert.ok(Math.abs(JAPAN_MAX_ZOOM_OUT.longitudeDelta - landLngSpan * JAPAN_VIEW_PADDING) < 0.01);
});

test("clampMapRegion keeps the camera span so tier coverage matches the screen", () => {
  const clamped = clampMapRegion({
    latitude: 37.5,
    longitude: 137,
    latitudeDelta: 40,
    longitudeDelta: 50,
  });
  assert.equal(clamped.latitudeDelta, 40);
  assert.equal(clamped.longitudeDelta, 50);
  assert.equal(clamped.latitude, 37.5);
  assert.equal(clamped.longitude, 137);
});

test("clampMapRegion keeps center near Japan when panned far away", () => {
  const clamped = clampMapRegion({
    latitude: 10,
    longitude: 80,
    latitudeDelta: 10,
    longitudeDelta: 10,
  });
  assert.ok(clamped.latitude >= 19);
  assert.ok(clamped.longitude > 110);
});

test("clampMapRegion leaves regional zoom unchanged", () => {
  const view = {
    latitude: 35.69,
    longitude: 139.69,
    latitudeDelta: 0.5,
    longitudeDelta: 0.5,
  };
  const clamped = clampMapRegion(view);
  assert.ok(mapRegionsEqual(clamped, view));
});

test("mapRegionNeedsSnap ignores tiny floating-point drift", () => {
  const raw = {
    latitude: 35.69,
    longitude: 139.69,
    latitudeDelta: 0.5,
    longitudeDelta: 0.5,
  };
  const clamped = clampMapRegion(raw);
  assert.equal(mapRegionNeedsSnap(raw, clamped), false);
});

test("mapRegionNeedsSnap ignores pan outside Japan when zoom is regional", () => {
  const raw = {
    latitude: 10,
    longitude: 80,
    latitudeDelta: 0.5,
    longitudeDelta: 0.5,
  };
  const clamped = clampMapRegion(raw);
  assert.equal(mapRegionNeedsSnap(raw, clamped), false);
});

test("mapRegionNeedsSnap ignores the extra span a tall screen adds on one axis", () => {
  const raw = {
    latitude: JAPAN_NATIONAL_CENTER.latitude,
    longitude: JAPAN_NATIONAL_CENTER.longitude,
    latitudeDelta: JAPAN_MAX_ZOOM_OUT.latitudeDelta + 12,
    longitudeDelta: JAPAN_MAX_ZOOM_OUT.longitudeDelta,
  };
  const clamped = clampMapRegion(raw);
  assert.equal(mapRegionNeedsSnap(raw, clamped), false);
});

test("mapRegionNeedsSnap does not fly back when the screen is larger than Japan", () => {
  const raw = {
    latitude: 35.1,
    longitude: 138.25,
    latitudeDelta: 35,
    longitudeDelta: 45,
  };
  const clamped = clampMapRegion(raw);
  assert.equal(mapRegionNeedsSnap(raw, clamped), false);
});

test("regionExceedsJapanZoomLimit detects world-scale zoom", () => {
  assert.equal(
    regionExceedsJapanZoomLimit({
      latitude: 0,
      longitude: 0,
      latitudeDelta: 120,
      longitudeDelta: 180,
    }),
    true,
  );
});

test("japanNativeMinZoomLevel blocks national frame zoom-out", () => {
  assert.ok(japanNativeMinZoomLevel() >= 4);
});

test("outsideJapanMaskRings uses 4 non-overlapping strips", () => {
  const rings = outsideJapanMaskRings();
  assert.equal(rings.length, 4);
  for (const ring of rings) {
    assert.equal(ring.length, 4);
  }
});

test("outsideJapanMaskLeafletRings is outer world plus rectangular hole", () => {
  const rings = outsideJapanMaskLeafletRings();
  assert.equal(rings.length, 2);
  assert.equal(rings[0]?.length, 4);
  assert.equal(rings[1]?.length, 4);
});

test("GPS location lands in municipality and panning at that zoom stays there", async () => {
  await loadPrefectureBoundaries();
  assert.equal(USER_LOCATION_DELTA, 0.08);
  const ome = viewForUserLocation({ latitude: 35.788, longitude: 139.275 });
  const tokyo = viewForUserLocation({ latitude: 35.68, longitude: 139.76 });
  assert.equal(liveHeatSheet(ome).heat, "municipality");
  assert.equal(liveHeatSheet(tokyo).heat, "municipality");
  assert.notEqual(liveHeatSheet(ome).heat, "prefecture");
  const pan = viewForUserLocation({ latitude: 35.861, longitude: 139.645 });
  const held = freezeHeatSheetOnPan(ome, pan, liveHeatSheet(ome));
  assert.equal(held.heat, "municipality");
});
