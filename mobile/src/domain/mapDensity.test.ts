import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildHeatCellsForView,
  buildMunicipalityHeatCells,
  buildPrefectureHeatCells,
  countToColor,
  effectiveHeatLayer,
  heatLayerForView,
  nextHeatLayer,
  ZERO_COUNT_COLOR,
  shouldShowPins,
  viewportAreaSqKm,
  MACRO_HEAT_OFF_MIN_SQ_KM,
  MACRO_HEAT_ON_MAX_SQ_KM,
  PREFECTURE_HEAT_OFF_MIN_SQ_KM,
  PREFECTURE_HEAT_ON_MAX_SQ_KM,
} from "./mapDensity";

test("viewportAreaSqKm estimates area from deltas", () => {
  const area = viewportAreaSqKm({
    latitude: 35,
    longitude: 139,
    latitudeDelta: 0.1,
    longitudeDelta: 0.1,
  });
  assert.ok(area > 50 && area < 150);
});

test("shouldShowPins is true for ~100 sq km views", () => {
  assert.equal(
    shouldShowPins({
      latitude: 35,
      longitude: 139,
      latitudeDelta: 0.08,
      longitudeDelta: 0.08,
    }),
    true,
  );
  assert.equal(
    shouldShowPins({
      latitude: 35,
      longitude: 139,
      latitudeDelta: 1.4,
      longitudeDelta: 1.4,
    }),
    false,
  );
});

test("countToColor maps buckets cool to hot", () => {
  assert.equal(countToColor(0), ZERO_COUNT_COLOR);
  assert.equal(countToColor(5), "#3b82f6");
  assert.equal(countToColor(50), "#06b6d4");
  assert.equal(countToColor(500), "#f59e0b");
  assert.equal(countToColor(5000), "#ef4444");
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
  const cells = buildHeatCellsForView(
    [{ latitude: 35.69, longitude: 139.69 }],
    national,
  );
  assert.equal(cells.length, 9);
  const kanto = cells.find((c) => c.id === "kanto");
  assert.equal(kanto?.count, 1);
  assert.equal(kanto?.layer, "macro");
});

test("buildHeatCellsForView uses prefecture bins at mid zoom", () => {
  const regional = {
    latitude: 35.69,
    longitude: 139.69,
    latitudeDelta: 5,
    longitudeDelta: 5,
  };
  assert.equal(heatLayerForView(regional), "prefecture");
  const cells = buildHeatCellsForView(
    [{ latitude: 35.69, longitude: 139.69 }],
    regional,
  );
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

test("effectiveHeatLayer upgrades tier when zooming out past thresholds", () => {
  const wide = {
    latitude: 36.24807,
    longitude: 138.96861,
    latitudeDelta: 4.6121,
    longitudeDelta: 4.1364,
  };
  assert.ok(viewportAreaSqKm(wide) > PREFECTURE_HEAT_ON_MAX_SQ_KM);
  assert.equal(effectiveHeatLayer("municipality", wide), "prefecture");
});

test("nextHeatLayer switches municipality back to prefecture when zooming out", () => {
  const municipalityView = {
    latitude: 35.69,
    longitude: 139.69,
    latitudeDelta: 0.5,
    longitudeDelta: 0.5,
  };
  const zoomedOut = {
    latitude: 35.69,
    longitude: 139.69,
    latitudeDelta: 2.6,
    longitudeDelta: 2.6,
  };
  assert.equal(nextHeatLayer("municipality", municipalityView), "municipality");
  assert.equal(nextHeatLayer("municipality", zoomedOut), "prefecture");
});

test("nextHeatLayer hysteresis avoids flip-flop when zooming in and out", () => {
  const macroView = {
    latitude: 36,
    longitude: 138,
    latitudeDelta: 12,
    longitudeDelta: 12,
  };
  const prefectureView = {
    latitude: 35.69,
    longitude: 139.69,
    latitudeDelta: 3,
    longitudeDelta: 3,
  };
  const municipalityView = {
    latitude: 35.69,
    longitude: 139.69,
    latitudeDelta: 0.5,
    longitudeDelta: 0.5,
  };

  assert.ok(viewportAreaSqKm(macroView) >= MACRO_HEAT_ON_MAX_SQ_KM);
  assert.ok(viewportAreaSqKm(prefectureView) < MACRO_HEAT_OFF_MIN_SQ_KM);
  assert.ok(viewportAreaSqKm(prefectureView) >= PREFECTURE_HEAT_ON_MAX_SQ_KM);
  assert.ok(viewportAreaSqKm(municipalityView) < PREFECTURE_HEAT_OFF_MIN_SQ_KM);

  let layer = heatLayerForView(macroView);
  assert.equal(layer, "macro");
  layer = nextHeatLayer(layer, prefectureView);
  assert.equal(layer, "prefecture");
  layer = nextHeatLayer(layer, municipalityView);
  assert.equal(layer, "municipality");
  layer = nextHeatLayer(layer, prefectureView);
  assert.equal(layer, "prefecture");
  layer = nextHeatLayer(layer, macroView);
  assert.equal(layer, "macro");

  assert.ok(MACRO_HEAT_OFF_MIN_SQ_KM < MACRO_HEAT_ON_MAX_SQ_KM);
  assert.ok(PREFECTURE_HEAT_OFF_MIN_SQ_KM < PREFECTURE_HEAT_ON_MAX_SQ_KM);
});

test("buildHeatCellsForView uses municipality bins when zoomed in", () => {
  const regional = {
    latitude: 35.69,
    longitude: 139.69,
    latitudeDelta: 1,
    longitudeDelta: 1,
  };
  const cells = buildHeatCellsForView(
    [{ latitude: 35.69, longitude: 139.69 }],
    regional,
  );
  const withReports = cells.filter((c) => c.count > 0);
  assert.equal(withReports.length, 1);
  assert.match(withReports[0]?.id ?? "", /^\d+$/);
  assert.ok(cells.some((c) => c.count === 0 && c.color === ZERO_COUNT_COLOR));
});
