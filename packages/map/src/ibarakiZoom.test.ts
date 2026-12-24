import { before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { areaLabelsForView } from "./areaLabels";
import { alignedHeatOverlay, heatCellsFromAggregates, overlayCellsForDisplay } from "./mapDensity";
import { resolveMapTier, type MapTierState } from "./mapTier";
import type { MapRegionView } from "./mapView";
import {
  loadMunicipalitiesForPrefectures,
  loadPrefectureBoundaries,
  prefectureCodeForMunicipality,
  prefectureCodesInView,
} from "./regions/boundaries";

const MUNICIPALITY: MapTierState = { heat: "municipality", pins: false };
const MACRO: MapTierState = { heat: "macro", pins: false };

/** Naka, Ibaraki — the camera in the reported screenshot before zoom-out. */
const nakaView: MapRegionView = {
  latitude: 36.4575,
  longitude: 140.4866667,
  latitudeDelta: 0.28,
  longitudeDelta: 0.22,
};

/** Ibaraki still fills ~50% so we stay in municipality, but neighbors are on screen. */
const ibarakiWideView: MapRegionView = {
  latitude: 36.34,
  longitude: 140.27,
  latitudeDelta: 2.05,
  longitudeDelta: 1.7,
};

/** Kanto / national-ish camera after zooming out past the 45% prefecture line. */
const kantoView: MapRegionView = {
  latitude: 36.2,
  longitude: 139.5,
  latitudeDelta: 4.4,
  longitudeDelta: 3.6,
};

const nationalView: MapRegionView = {
  latitude: 36.2,
  longitude: 139.5,
  latitudeDelta: 22.6256,
  longitudeDelta: 18.1055,
};

before(() =>
  Promise.all([loadPrefectureBoundaries(), loadMunicipalitiesForPrefectures(["ibaraki"])]),
);

test("zoom into Naka lands on municipality tier", () => {
  const tier = resolveMapTier(MACRO, nakaView);
  assert.equal(tier.heat, "municipality");
});

test("zoom out from Naka past 45% prefecture coverage leaves municipality", () => {
  const fromNaka = resolveMapTier(MACRO, nakaView);
  assert.equal(fromNaka.heat, "municipality");
  const kanto = resolveMapTier(fromNaka, kantoView);
  assert.notEqual(kanto.heat, "municipality");
  assert.ok(kanto.heat === "prefecture" || kanto.heat === "macro");
  const national = resolveMapTier(kanto, nationalView);
  assert.equal(national.heat, "macro");
});

test("municipality view draws neighbor land from the preloaded mesh", () => {
  const cells = heatCellsFromAggregates(
    [
      { regionId: "082261", count: 1 },
      { regionId: "tochigi", count: 3 },
      { regionId: "chiba", count: 2 },
    ],
    ibarakiWideView,
    "municipality",
  );
  assert.ok(
    cells.some((cell) => cell.layer === "municipality"),
    "loaded Ibaraki municipalities should paint",
  );
  const neighbors = prefectureCodesInView(ibarakiWideView).filter((code) => code !== "ibaraki");
  assert.ok(neighbors.length > 0, "Ibaraki zoom should still see neighboring prefectures");
  for (const code of ["tochigi", "chiba", "saitama", "gunma", "fukushima"]) {
    if (!neighbors.includes(code)) continue;
    const hasLand =
      cells.some((cell) => cell.id === code && cell.layer === "prefecture") ||
      cells.some(
        (cell) => cell.layer === "municipality" && prefectureCodeForMunicipality(cell.id) === code,
      );
    assert.ok(hasLand, `${code} must keep land`);
  }
  assert.equal(cells.find((cell) => cell.id === "ibaraki")?.layer, undefined);
});

test("stale Ibaraki municipality cells cannot keep a Kanto region label", () => {
  const leftover = heatCellsFromAggregates(
    [{ regionId: "082261", count: 1 }],
    nakaView,
    "municipality",
  );
  assert.ok(leftover.some((cell) => cell.layer === "municipality"));

  const next = resolveMapTier(MUNICIPALITY, kantoView);
  const overlay = alignedHeatOverlay(next.heat, leftover);
  assert.equal(overlay.layer, next.heat);
  assert.equal(
    overlayCellsForDisplay(next.heat, leftover).some((cell) => cell.layer === "municipality"),
    next.heat === "municipality",
  );
  const labels = areaLabelsForView(kantoView, overlay.layer, "en", 400, 780);
  if (overlay.layer !== "macro") {
    assert.ok(
      !labels.some((label) => label.text === "Kanto"),
      `Kanto must not render beside ${overlay.layer} polygons`,
    );
  }
  if (overlay.layer === "macro") {
    assert.equal(
      overlay.cells.some((cell) => cell.layer === "municipality"),
      false,
    );
  }
});

test("TopoJSON parse + municipality recolor stay in tens of ms", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const topoPath = join(here, "regions/boundaries/japan.topo.generated.json");
  const tRead = performance.now();
  const raw = readFileSync(topoPath, "utf8");
  const tParse = performance.now();
  JSON.parse(raw);
  const parseMs = performance.now() - tParse;
  const readMs = tParse - tRead;

  const aggregates = [
    { regionId: "ibaraki", count: 12 },
    { regionId: "tochigi", count: 4 },
    { regionId: "tokyo", count: 40 },
    { regionId: "082261", count: 1 },
  ];
  const tCells = performance.now();
  const cells = heatCellsFromAggregates(aggregates, ibarakiWideView, "municipality");
  const overlay = alignedHeatOverlay("municipality", cells);
  const cellMs = performance.now() - tCells;

  assert.ok(overlay.cells.length > 0);
  assert.ok(parseMs < 80, `TopoJSON parse was ${parseMs.toFixed(1)}ms`);
  assert.ok(cellMs < 40, `municipality recolor was ${cellMs.toFixed(1)}ms`);
  console.log(
    JSON.stringify({
      topoJsonBytes: raw.length,
      readMs: +readMs.toFixed(2),
      parseMs: +parseMs.toFixed(2),
      recolorMs: +cellMs.toFixed(2),
      overlayCells: overlay.cells.length,
    }),
  );
});
