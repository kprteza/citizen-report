import { test } from "node:test";
import assert from "node:assert/strict";
import {
  heatCellsFromAggregates,
  heatLayerForView,
  resolveHeatAggregatesForLayer,
} from "./mapDensity";

test("resolveHeatAggregatesForLayer avoids macro ids when display is prefecture", () => {
  const view = {
    latitude: 35.69,
    longitude: 139.69,
    latitudeDelta: 5,
    longitudeDelta: 5,
  };
  assert.equal(heatLayerForView(view), "prefecture");
  const macroState = {
    layer: "macro" as const,
    cells: [{ regionId: "kanto", count: 12 }],
  };
  const reports = [{ latitude: 35.69, longitude: 139.69 }];
  const aggregates = resolveHeatAggregatesForLayer("prefecture", macroState, {
    cacheKey: "all:prefecture",
    cache: new Map(),
    reports,
    view,
  });
  const cells = heatCellsFromAggregates(aggregates, view, "prefecture");
  const tokyo = cells.find((c) => c.id === "tokyo");
  assert.equal(tokyo?.count, 1);
  assert.notEqual(tokyo?.count, 0);
});

test("resolveHeatAggregatesForLayer falls back when server cells are still empty", () => {
  const view = {
    latitude: 35.69,
    longitude: 139.69,
    latitudeDelta: 5,
    longitudeDelta: 5,
  };
  const emptyPrefState = { layer: "prefecture" as const, cells: [] as { regionId: string; count: number }[] };
  const reports = [{ latitude: 35.69, longitude: 139.69 }];
  const aggregates = resolveHeatAggregatesForLayer("prefecture", emptyPrefState, {
    cacheKey: "all:prefecture",
    cache: new Map(),
    reports,
    view,
  });
  assert.ok(aggregates.some((a) => a.regionId === "tokyo" && a.count > 0));
});