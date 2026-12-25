import { before, test } from "node:test";
import assert from "node:assert/strict";
import { mercatorX, mercatorY } from "./lock";
import { resolveMapTier, type MapTierState } from "./mapTier";
import type { MapRegionView } from "./mapView";
import { loadPrefectureBoundaries } from "./regions/boundaries";
import {
  bboxFullyInside,
  prefectureMainLandmassBbox,
  samplePrefectureCoverage,
  sampleSoloPrefecture,
} from "./viewportCoverage";

const MACRO: MapTierState = { heat: "macro", pins: false };
const PREFECTURE: MapTierState = { heat: "prefecture", pins: false };

function latFromMercatorY(y: number): number {
  return (180 / Math.PI) * (2 * Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) - Math.PI / 2);
}

function leafletView(
  latitude: number,
  longitude: number,
  zoom: number,
  width = 412,
  height = 915,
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

before(() => loadPrefectureBoundaries());

test("Tokyo mainland bbox ignores Ogasawara", () => {
  const box = prefectureMainLandmassBbox("tokyo");
  assert.ok(box);
  const [minLat, minLng, maxLat, maxLng] = box;
  assert.ok(minLat > 35.4, `mainland south ${minLat}`);
  assert.ok(maxLng < 141, `mainland east ${maxLng} must not reach Ogasawara`);
  assert.ok(minLng > 138.5 && minLng < 139.2, `Okutama west ${minLng}`);
});

test("Kanto camera with several prefectures fully inside stays prefecture", () => {
  const kanto = leafletView(36.05, 139.75, 7.9, 412, 822);
  assert.equal(sampleSoloPrefecture(kanto).value, 0);
  assert.equal(resolveMapTier(MACRO, kanto).heat, "prefecture");
  assert.equal(resolveMapTier(PREFECTURE, kanto).heat, "prefecture");
});

test("zooming into Tokyo while neighbors are clipped opens municipalities", () => {
  const tokyoFocus = leafletView(35.75, 139.55, 9.2);
  assert.ok(samplePrefectureCoverage(tokyoFocus).value < 0.5);
  const tokyoBox = prefectureMainLandmassBbox("tokyo")!;
  const saitamaBox = prefectureMainLandmassBbox("saitama")!;
  const kanagawaBox = prefectureMainLandmassBbox("kanagawa")!;
  assert.equal(bboxFullyInside(saitamaBox, tokyoFocus), false);
  assert.equal(bboxFullyInside(kanagawaBox, tokyoFocus), false);
  assert.equal(sampleSoloPrefecture(tokyoFocus).value, 1);
  assert.equal(resolveMapTier(MACRO, tokyoFocus).heat, "municipality");
  assert.equal(resolveMapTier(PREFECTURE, tokyoFocus).heat, "municipality");
  void tokyoBox;
});

test("zooming out so Tokyo + Kanagawa + Saitama all fit returns to prefecture", () => {
  const wide = leafletView(35.7, 139.43, 8.4);
  const tokyoBox = prefectureMainLandmassBbox("tokyo")!;
  const saitamaBox = prefectureMainLandmassBbox("saitama")!;
  const kanagawaBox = prefectureMainLandmassBbox("kanagawa")!;
  assert.equal(bboxFullyInside(tokyoBox, wide), true);
  assert.equal(bboxFullyInside(saitamaBox, wide), true);
  assert.equal(bboxFullyInside(kanagawaBox, wide), true);
  assert.equal(sampleSoloPrefecture(wide).value, 0);
  assert.equal(resolveMapTier(MACRO, wide).heat, "prefecture");
  assert.equal(resolveMapTier({ heat: "municipality", pins: false }, wide).heat, "prefecture");
});

test("fast and slow paths to the same Tokyo camera match", () => {
  const camera = leafletView(35.7, 139.55, 9.4);
  assert.deepEqual(resolveMapTier(MACRO, camera), resolveMapTier(PREFECTURE, camera));
  assert.equal(resolveMapTier(MACRO, camera).heat, "municipality");
});
