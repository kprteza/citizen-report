import { before, test } from "node:test";
import assert from "node:assert/strict";
import { hasPannedFromScope, mapBreadcrumbParts, pinDetailLocationLabel } from "./mapBreadcrumb";
import {
  loadMunicipalitiesForPrefectures,
  loadPrefectureBoundaries,
} from "../regions/boundaries";

before(() =>
  Promise.all([loadPrefectureBoundaries(), loadMunicipalitiesForPrefectures(["tokyo"])]),
);

const OME_VIEW = {
  latitude: 35.7883,
  longitude: 139.2944,
  latitudeDelta: 0.05,
  longitudeDelta: 0.05,
};

test("mapBreadcrumbParts adapts to zoom tier in English and Japanese", () => {
  assert.deepEqual(mapBreadcrumbParts(OME_VIEW, "macro", "en"), ["Japan"]);
  assert.deepEqual(mapBreadcrumbParts(OME_VIEW, "prefecture", "en"), ["Japan", "Kantō"]);
  assert.deepEqual(mapBreadcrumbParts(OME_VIEW, "municipality", "en"), ["Kantō", "Tōkyō"]);
  assert.deepEqual(mapBreadcrumbParts(OME_VIEW, "pins", "en"), ["Tōkyō", "Ōme"]);

  assert.deepEqual(mapBreadcrumbParts(OME_VIEW, "macro", "ja"), ["日本"]);
  assert.deepEqual(mapBreadcrumbParts(OME_VIEW, "pins", "ja"), ["東京都", "青梅市"]);
});

test("pinDetailLocationLabel names the municipality under a pin", () => {
  const ome = { latitude: OME_VIEW.latitude, longitude: OME_VIEW.longitude };
  assert.equal(pinDetailLocationLabel(ome, "en"), "Ōme, Tōkyō");
  assert.equal(pinDetailLocationLabel(ome, "ja"), "青梅市、東京都");
  assert.equal(pinDetailLocationLabel({ latitude: 0, longitude: 0 }, "en"), "");
});

test("hasPannedFromScope detects significant pan or zoom drift", () => {
  const anchor = { latitude: 35.69, longitude: 139.69, latitudeDelta: 0.5, longitudeDelta: 0.5 };
  assert.equal(hasPannedFromScope(anchor, anchor), false);
  assert.equal(hasPannedFromScope({ ...anchor, latitude: 35.7 }, anchor), false);
  assert.equal(hasPannedFromScope({ ...anchor, latitude: 36.1 }, anchor), true);
  assert.equal(
    hasPannedFromScope({ ...anchor, latitudeDelta: 0.1, longitudeDelta: 0.1 }, anchor),
    true,
  );
});
