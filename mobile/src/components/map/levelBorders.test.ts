import { before, test } from "node:test";
import assert from "node:assert/strict";
import { JAPAN_NATIONAL_VIEW } from "./japanMapLimits";
import { borderLevelForHeatLayer, borderLinesForLevel, macroBorderLines } from "./levelBorders";
import {
  loadMunicipalitiesForPrefectures,
  loadPrefectureBoundaries,
} from "../../regions/boundaries";
import { prefectureBorderLineRings } from "../../regions/boundaries/prefectureDisplay";

before(() =>
  Promise.all([loadPrefectureBoundaries(), loadMunicipalitiesForPrefectures(["tokyo"])]),
);

function vertices(lines: { length: number }[]): number {
  return lines.reduce((n, line) => n + line.length, 0);
}

test("heat tier selects region, prefecture, then municipality borders", () => {
  assert.equal(borderLevelForHeatLayer("macro"), "macro");
  assert.equal(borderLevelForHeatLayer("prefecture"), "prefecture");
  assert.equal(borderLevelForHeatLayer("municipality"), "municipality");
  assert.equal(borderLevelForHeatLayer("pins"), "municipality");
});

test("macro outlines drop interior prefecture borders", () => {
  const macro = macroBorderLines();
  const prefecture = prefectureBorderLineRings("regional");
  assert.ok(macro.length > 8);
  assert.ok(vertices(macro) < vertices(prefecture));
});

test("municipality borders are limited to the viewport", () => {
  const national = borderLinesForLevel("municipality", JAPAN_NATIONAL_VIEW);
  const city = borderLinesForLevel("municipality", {
    latitude: 35.69,
    longitude: 139.7,
    latitudeDelta: 0.2,
    longitudeDelta: 0.2,
  });
  assert.ok(city.length > 0);
  assert.ok(city.length < national.length);
});
