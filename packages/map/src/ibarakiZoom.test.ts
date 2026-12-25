import { before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { areaLabelsForView } from "./areaLabels";
import { alignedHeatOverlay, heatCellsFromAggregates, overlayCellsForDisplay } from "./mapDensity";
import { resolveMapTier, type MapTierState } from "./mapTier";
import { freezeHeatSheetOnPan, liveHeatSheet } from "./liveTierStandalone";
import { sameMapLibreZoom, sameMapZoom, type MapRegionView } from "./mapView";
import { samplePrefectureCoverage } from "./viewportCoverage";
import { mercatorX, mercatorY } from "./lock";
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

/** Kanto / national-ish camera after zooming out past the 50% prefecture line. */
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

test("zoom out from Naka past 50% prefecture coverage leaves municipality", () => {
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
  assert.ok(parseMs < 200, `TopoJSON parse was ${parseMs.toFixed(1)}ms`);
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

function latFromMercatorY(y: number): number {
  return (180 / Math.PI) * (2 * Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) - Math.PI / 2);
}

function leafletView(
  latitude: number,
  longitude: number,
  zoom: number,
  width = 412,
  height = 822,
): MapRegionView {
  const scale = 256 * 2 ** zoom;
  const cx = mercatorX(longitude) * scale;
  const cy = mercatorY(latitude) * scale;
  const west = ((cx - width / 2) / scale - 0.5) * 360;
  const east = ((cx + width / 2) / scale - 0.5) * 360;
  const north = latFromMercatorY((cy - height / 2) / scale);
  const south = latFromMercatorY((cy + height / 2) / scale);
  return {
    latitude: (north + south) / 2,
    longitude: (west + east) / 2,
    latitudeDelta: north - south,
    longitudeDelta: east - west,
  };
}

test("Ibaraki-centered zoom opens municipalities even when land is under 50%", () => {
  const early = leafletView(36.34, 140.45, 9);
  const land = samplePrefectureCoverage(early);
  assert.ok(land.value < 0.5, `Ibaraki land at z9 is ${land.value.toFixed(3)}, expected under 50%`);
  assert.equal(resolveMapTier(MACRO, early).heat, "municipality");
  assert.equal(resolveMapTier({ heat: "prefecture", pins: false }, early).heat, "municipality");
});

test("deeper Ibaraki zoom still municipalities, including 50% land", () => {
  const deep = leafletView(36.34, 140.45, 10);
  assert.ok(samplePrefectureCoverage(deep).value >= 0.5);
  assert.equal(resolveMapTier(MACRO, deep).heat, "municipality");
});

test("sameMapZoom is true for a sideways pan and false for a pinch", () => {
  const ibaraki = leafletView(36.34, 140.45, 10);
  const tokyo = leafletView(35.68, 139.7, 10);
  const closer = leafletView(36.34, 140.45, 11);
  assert.equal(sameMapZoom(ibaraki, tokyo), true);
  assert.equal(sameMapZoom(ibaraki, closer), false);
});

test("panning from Ibaraki municipalities to Tokyo at the same zoom keeps the tier", () => {
  const ibaraki = leafletView(36.34, 140.45, 10);
  const tokyo = leafletView(35.68, 139.7, 10);
  const entered = resolveMapTier(MACRO, ibaraki);
  assert.equal(entered.heat, "municipality");
  assert.equal(sameMapZoom(ibaraki, tokyo), true);
  const started = liveHeatSheet(ibaraki);
  assert.equal(started.heat, "municipality");
  const afterPan = freezeHeatSheetOnPan(ibaraki, tokyo, started);
  assert.equal(afterPan.heat, "municipality");
  assert.equal(sameMapLibreZoom(10, 10), true);
  assert.equal(sameMapLibreZoom(10, 10.002), false);
});
