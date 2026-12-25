import { before, test } from "node:test";
import assert from "node:assert/strict";
import {
  loadMunicipalitiesForPrefectures,
  loadPrefectureBoundaries,
  mapViewForHeatCell,
  municipalityCodeForPoint,
  prefectureCodeForPoint,
} from "./index";

before(() =>
  Promise.all([
    loadPrefectureBoundaries(),
    loadMunicipalitiesForPrefectures(["tokyo", "saitama", "kanagawa"]),
  ]),
);
import {
  MACRO_HEAT_OFF_MIN_SQ_KM,
  PREFECTURE_HEAT_OFF_MIN_SQ_KM,
  viewportAreaSqKm,
} from "../../mapDensity";

const OME = { latitude: 35.7883, longitude: 139.2944 };

test("prefectureCodeForPoint places Ōme in Tōkyō not Saitama", () => {
  assert.equal(prefectureCodeForPoint(OME), "tokyo");
});

test("municipalityCodeForPoint places Ōme in the Ōme municipality", () => {
  assert.equal(municipalityCodeForPoint(OME), "132055");
});

test("mapViewForHeatCell drills macro -> prefecture -> municipality -> pins cleanly", () => {
  const kantoView = mapViewForHeatCell({ id: "kanto", layer: "macro" });
  assert.ok(kantoView);
  assert.ok(viewportAreaSqKm(kantoView) < MACRO_HEAT_OFF_MIN_SQ_KM);

  // Tokyo has remote Pacific islands in its raw bbox; drill-down must stay on mainland Tokyo.
  const tokyoView = mapViewForHeatCell({ id: "tokyo", layer: "prefecture" });
  assert.ok(tokyoView);
  assert.ok(tokyoView.latitude > 35 && tokyoView.latitude < 36.2);
  assert.ok(viewportAreaSqKm(tokyoView) < PREFECTURE_HEAT_OFF_MIN_SQ_KM);

  const omeView = mapViewForHeatCell({ id: "132055", layer: "municipality" });
  assert.ok(omeView);
  assert.ok(viewportAreaSqKm(omeView) < 80);
});
