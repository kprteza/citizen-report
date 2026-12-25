import { before, test } from "node:test";
import assert from "node:assert/strict";
import {
  heatCellsFromAggregates,
  heatLayerForView,
  heatQueryKey,
  resolveHeatAggregatesForLayer,
} from "./mapDensity";
import { loadPrefectureBoundaries } from "../regions/boundaries";

before(() => loadPrefectureBoundaries());

test("resolveHeatAggregatesForLayer uses nationwide cache, not report PIP", () => {
  const view = {
    latitude: 36.026,
    longitude: 139.75,
    latitudeDelta: 3.9124,
    longitudeDelta: 2.4256,
  };
  assert.equal(heatLayerForView(view), "prefecture");
  const macroState = {
    layer: "macro" as const,
    cells: [{ regionId: "kanto", count: 12 }],
  };
  const reports = [{ latitude: 35.69, longitude: 139.69 }];
  const cache = new Map([["all:prefecture", [{ regionId: "tokyo", count: 4 }]]]);
  const aggregates = resolveHeatAggregatesForLayer("prefecture", macroState, {
    cacheKey: "all:prefecture",
    cache,
    reports,
    view,
  });
  const cells = heatCellsFromAggregates(aggregates, view, "prefecture");
  const tokyo = cells.find((c) => c.id === "tokyo");
  assert.equal(tokyo?.count, 4);
});

test("resolveHeatAggregatesForLayer does not point-in-polygon on a cache miss", () => {
  const view = {
    latitude: 35.69,
    longitude: 139.69,
    latitudeDelta: 5,
    longitudeDelta: 5,
  };
  const emptyPrefState = {
    layer: "prefecture" as const,
    cells: [] as { regionId: string; count: number }[],
  };
  const reports = [{ latitude: 35.69, longitude: 139.69 }];
  const aggregates = resolveHeatAggregatesForLayer("prefecture", emptyPrefState, {
    cacheKey: "all:prefecture",
    cache: new Map(),
    reports,
    view,
  });
  assert.deepEqual(aggregates, []);
});

test("a settled empty heat response is not replaced with another query", () => {
  const view = {
    latitude: 35.69,
    longitude: 139.69,
    latitudeDelta: 5,
    longitudeDelta: 5,
  };
  const key = heatQueryKey("all", "prefecture", "2026-06-01T00:00:00.000Z");
  const aggregates = resolveHeatAggregatesForLayer(
    "prefecture",
    { layer: "prefecture", cells: [], key, ready: true },
    {
      cacheKey: key,
      cache: new Map(),
      reports: [{ latitude: 35.69, longitude: 139.69 }],
      view,
    },
  );
  assert.deepEqual(aggregates, []);
});

test("heat cells from a different time range are not reused", () => {
  const view = {
    latitude: 36.2,
    longitude: 138.2,
    latitudeDelta: 22,
    longitudeDelta: 32,
  };
  const aggregates = resolveHeatAggregatesForLayer(
    "macro",
    {
      layer: "macro",
      cells: [{ regionId: "kanto", count: 40 }],
      key: heatQueryKey("all", "macro", undefined),
      ready: true,
    },
    {
      cacheKey: heatQueryKey("all", "macro", "2026-06-14T00:00:00.000Z"),
      cache: new Map(),
      reports: [],
      view,
    },
  );
  assert.equal(aggregates.find((cell) => cell.regionId === "kanto")?.count ?? 0, 0);
});
