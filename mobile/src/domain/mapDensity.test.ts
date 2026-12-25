import { before, test } from "node:test";
import assert from "node:assert/strict";
import {
  buildHeatCellsForView,
  buildMunicipalityHeatCells,
  buildPrefectureHeatCells,
  countToColor,
  effectiveHeatLayer,
  heatCellsFromAggregates,
  heatLayerForView,
  nextHeatLayer,
  COUNT_PENDING,
  UNLOADED_LAND_COLOR,
  ZERO_COUNT_COLOR,
  shouldShowPins,
  viewportAreaSqKm,
} from "./mapDensity";
import { loadMunicipalitiesForPrefectures, loadPrefectureBoundaries } from "../regions/boundaries";

before(() =>
  Promise.all([
    loadPrefectureBoundaries(),
    loadMunicipalitiesForPrefectures(["tokyo", "saitama", "kanagawa"]),
  ]),
);

test("viewportAreaSqKm estimates area from deltas", () => {
  const area = viewportAreaSqKm({
    latitude: 35,
    longitude: 139,
    latitudeDelta: 0.1,
    longitudeDelta: 0.1,
  });
  assert.ok(area > 50 && area < 150);
});

test("shouldShowPins follows one municipality covering half the view", () => {
  assert.equal(
    shouldShowPins({
      latitude: 35.69,
      longitude: 139.7,
      latitudeDelta: 0.02,
      longitudeDelta: 0.02,
    }),
    true,
  );
  assert.equal(
    shouldShowPins({
      latitude: 36,
      longitude: 138,
      latitudeDelta: 8,
      longitudeDelta: 8,
    }),
    false,
  );
});

test("countToColor maps the Google Weather AQI ramp", () => {
  assert.equal(countToColor(0), ZERO_COUNT_COLOR);
  assert.equal(countToColor(0), "#86efac");
  assert.equal(countToColor(5), "#16a34a");
  assert.equal(countToColor(50), "#facc15");
  assert.equal(countToColor(500), "#f97316");
  assert.equal(countToColor(5000), "#ef4444");
});

test("unloaded nationwide counts paint dark land, not zero-report green", () => {
  const national = {
    latitude: 37.5,
    longitude: 137,
    latitudeDelta: 16,
    longitudeDelta: 16,
  };
  const pending = heatCellsFromAggregates([], national, "macro", false);
  assert.ok(pending.length > 0);
  assert.ok(pending.every((c) => c.count === COUNT_PENDING && c.color === UNLOADED_LAND_COLOR));
  assert.ok(pending.every((c) => c.color !== ZERO_COUNT_COLOR));
  const zeros = heatCellsFromAggregates([], national, "macro", true);
  assert.ok(zeros.every((c) => c.count === 0 && c.color === ZERO_COUNT_COLOR));
});

test("buildPrefectureHeatCells groups reports by containing prefecture polygon", () => {
  const cells = buildPrefectureHeatCells([
    { latitude: 35.7883, longitude: 139.2944 },
    { latitude: 35.69, longitude: 139.69 },
    { latitude: 43.06, longitude: 141.35 },
  ]);
  assert.equal(cells.length, 47);
  const tokyo = cells.find((c) => c.id === "tokyo");
  const saitama = cells.find((c) => c.id === "saitama");
  const hokkaido = cells.find((c) => c.id === "hokkaido");
  assert.equal(tokyo?.count, 2);
  assert.equal(saitama?.count, 0);
  assert.equal(hokkaido?.count, 1);
  assert.equal(tokyo?.layer, "prefecture");
});

test("buildHeatCellsForView uses macro bins at national zoom", () => {
  const national = {
    latitude: 37.5,
    longitude: 137,
    latitudeDelta: 16,
    longitudeDelta: 16,
  };
  assert.equal(heatLayerForView(national), "macro");
  const cells = buildHeatCellsForView([{ latitude: 35.69, longitude: 139.69 }], national);
  assert.equal(cells.length, 9);
  const kanto = cells.find((c) => c.id === "kanto");
  assert.equal(kanto?.count, 1);
  assert.equal(kanto?.layer, "macro");
});

test("buildHeatCellsForView uses prefecture bins when one region fills the view", () => {
  const regional = {
    latitude: 36.026,
    longitude: 139.75,
    latitudeDelta: 3.9124,
    longitudeDelta: 2.4256,
  };
  assert.equal(heatLayerForView(regional), "prefecture");
  const cells = buildHeatCellsForView([{ latitude: 35.69, longitude: 139.69 }], regional);
  assert.ok(cells.length < 47);
  assert.ok(cells.every((c) => c.layer === "prefecture"));
  const tokyo = cells.find((c) => c.id === "tokyo");
  assert.equal(tokyo?.count, 1);
});

test("buildMunicipalityHeatCells groups reports by municipality polygon", () => {
  const view = {
    latitude: 35.79,
    longitude: 139.29,
    latitudeDelta: 0.5,
    longitudeDelta: 0.5,
  };
  const cells = buildMunicipalityHeatCells(
    [
      { latitude: 35.7883, longitude: 139.2944 },
      { latitude: 35.7885, longitude: 139.2946 },
    ],
    view,
  );
  const withReports = cells.filter((c) => c.count > 0);
  assert.equal(withReports.length, 1);
  assert.equal(withReports[0]?.id, "132055");
  assert.equal(withReports[0]?.count, 2);
  assert.ok(cells.length > withReports.length);
  assert.ok(cells.every((c) => c.count === 0 || c.count === 2));
});

test("effectiveHeatLayer keeps the stored zoom-locked tier on a wide pan", () => {
  const wide = {
    latitude: 36.2,
    longitude: 138.2,
    latitudeDelta: 12,
    longitudeDelta: 12,
  };
  assert.equal(effectiveHeatLayer("municipality", wide), "municipality");
});

test("nextHeatLayer steps in and out at the same 50% coverage", () => {
  const macroView = {
    latitude: 36.2,
    longitude: 139.5,
    latitudeDelta: 22.6256,
    longitudeDelta: 18.1055,
  };
  const prefectureView = {
    latitude: 36.026,
    longitude: 139.75,
    latitudeDelta: 3.9124,
    longitudeDelta: 2.4256,
  };
  const municipalityView = {
    latitude: 35.68,
    longitude: 139.7,
    latitudeDelta: 0.357,
    longitudeDelta: 0.2829,
  };
  assert.equal(heatLayerForView(macroView), "macro");
  assert.equal(nextHeatLayer("macro", prefectureView), "prefecture");
  assert.equal(nextHeatLayer("prefecture", macroView), "macro");
  assert.equal(nextHeatLayer("prefecture", municipalityView), "municipality");
  assert.equal(nextHeatLayer("municipality", prefectureView), "prefecture");
  assert.equal(nextHeatLayer("municipality", macroView), "macro");
});

test("buildHeatCellsForView uses municipality bins when one municipality fills the view", () => {
  const regional = {
    latitude: 35.69,
    longitude: 139.7,
    latitudeDelta: 0.03,
    longitudeDelta: 0.03,
  };
  const cells = buildHeatCellsForView([{ latitude: 35.69, longitude: 139.69 }], regional);
  const withReports = cells.filter((c) => c.count > 0);
  assert.equal(withReports.length, 1);
  assert.match(withReports[0]?.id ?? "", /^\d+$/);
  assert.ok(cells.some((c) => c.count === 0 && c.color === ZERO_COUNT_COLOR));
});
