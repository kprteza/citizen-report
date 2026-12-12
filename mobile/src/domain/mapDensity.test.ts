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

test("buildHeatCellsForView uses prefecture bins when one prefecture fills the view", () => {
  const regional = {
    latitude: 35.68,
    longitude: 139.7,
    latitudeDelta: 0.22,
    longitudeDelta: 0.25,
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

test("effectiveHeatLayer leaves municipality when the view opens up", () => {
  const wide = {
    latitude: 36.2,
    longitude: 138.2,
    latitudeDelta: 12,
    longitudeDelta: 12,
  };
  assert.equal(effectiveHeatLayer("municipality", wide), "macro");
});

test("nextHeatLayer switches municipality back to prefecture when zooming out", () => {
  const municipalityView = {
    latitude: 35.69,
    longitude: 139.7,
    latitudeDelta: 0.03,
    longitudeDelta: 0.03,
  };
  const zoomedOut = {
    latitude: 35.68,
    longitude: 139.7,
    latitudeDelta: 0.22,
    longitudeDelta: 0.25,
  };
  assert.equal(nextHeatLayer("municipality", municipalityView), "municipality");
  assert.equal(nextHeatLayer("municipality", zoomedOut), "prefecture");
});

test("nextHeatLayer hysteresis avoids flip-flop around half the screen", () => {
  const macroView = {
    latitude: 36,
    longitude: 138,
    latitudeDelta: 12,
    longitudeDelta: 12,
  };
  const almostPrefecture = {
    latitude: 35.68,
    longitude: 139.75,
    latitudeDelta: 0.35,
    longitudeDelta: 0.4,
  };
  const prefectureView = {
    latitude: 35.68,
    longitude: 139.7,
    latitudeDelta: 0.22,
    longitudeDelta: 0.25,
  };
  const municipalityView = {
    latitude: 35.69,
    longitude: 139.7,
    latitudeDelta: 0.03,
    longitudeDelta: 0.03,
  };

  let layer = heatLayerForView(macroView);
  assert.equal(layer, "macro");
  layer = nextHeatLayer(layer, almostPrefecture);
  assert.equal(layer, "macro");
  layer = nextHeatLayer(layer, prefectureView);
  assert.equal(layer, "prefecture");
  layer = nextHeatLayer(layer, almostPrefecture);
  assert.equal(layer, "prefecture");
  layer = nextHeatLayer(layer, municipalityView);
  assert.equal(layer, "municipality");
  layer = nextHeatLayer(layer, prefectureView);
  assert.equal(layer, "prefecture");
  layer = nextHeatLayer(layer, macroView);
  assert.equal(layer, "macro");
});

test("buildHeatCellsForView uses municipality bins when one municipality fills the view", () => {
  const regional = {
    latitude: 35.69,
    longitude: 139.7,
    latitudeDelta: 0.03,
    longitudeDelta: 0.03,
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
