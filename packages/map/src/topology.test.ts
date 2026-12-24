import { before, test } from "node:test";
import assert from "node:assert/strict";
import { loadJapanTopology } from "./regions/boundaries/topology";
import {
  getMunicipalityBoundary,
  getPrefectureBoundary,
  municipalityCodeForPoint,
  municipalityPrefectureLoaded,
  prefectureBoundariesLoaded,
  prefectureCodeForMunicipality,
  prefectureCodeForPoint,
} from "./regions/boundaries";
import { getLoadedRegions } from "./regions/boundaries/regionLoad";
import { JAPAN_PREFECTURES } from "./regions/catalog";
import { MACRO_REGIONS } from "./regions/macroRegions";
import { rollupMunicipalityHeat } from "./mapDensity";

const OME = { latitude: 35.7883, longitude: 139.2944 };

before(() => loadJapanTopology());

test("compact TopoJSON hydrates every prefecture and municipality", () => {
  assert.equal(prefectureBoundariesLoaded(), true);
  assert.equal(JAPAN_PREFECTURES.filter((p) => getPrefectureBoundary(p.code)).length, 47);
  assert.equal(Object.keys(getLoadedRegions()).length, 9);
  assert.ok(JAPAN_PREFECTURES.every((p) => municipalityPrefectureLoaded(p.code)));
  assert.ok(getMunicipalityBoundary("132055"));
  assert.ok(getMunicipalityBoundary("011002"));
});

test("TopoJSON rings still place Ōme in Tōkyō / Ōme", () => {
  assert.equal(prefectureCodeForPoint(OME), "tokyo");
  assert.equal(municipalityCodeForPoint(OME), "132055");
});

test("municipality counts roll up to prefecture and region locally", () => {
  assert.equal(prefectureCodeForMunicipality("132055"), "tokyo");
  const rolled = rollupMunicipalityHeat([
    { regionId: "132055", count: 2 },
    { regionId: "131041", count: 3 },
  ]);
  assert.equal(rolled.municipality.length, 2);
  const tokyo = rolled.prefecture.find((c) => c.regionId === "tokyo");
  assert.ok(tokyo && tokyo.count === 5);
  const kanto = rolled.macro.find((c) => c.regionId === "kanto");
  assert.ok(kanto && kanto.count === 5);
  assert.equal(MACRO_REGIONS.length, 9);
});
