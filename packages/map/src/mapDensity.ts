import type { MapRegionView } from "./mapView";
import {
  getMunicipalityBoundary,
  getPrefectureBoundary,
  municipalityCodeForPoint,
  municipalityCodesInView,
  prefectureCodeForMunicipality,
  prefectureCodeForPoint,
  prefectureCodesInView,
} from "./regions/boundaries";
import { getCity, nearestMunicipality } from "./regions/cities";
import { JAPAN_PREFECTURES } from "./regions/catalog";
import { MACRO_REGIONS, macroRegionForPrefecture } from "./regions/macroRegions";
import { distanceMeters } from "./geo";
import { resolveMapTier } from "./mapTier";
import {
  maxMunicipalityCoverage,
  maxPrefectureCoverage,
  maxRegionCoverage,
} from "./viewportCoverage";

export {
  createMapTierSession,
  evaluateMapTier,
  loadGeometryForView,
  needsMunicipalityGeometry,
  resolveMapTier,
} from "./mapTier";
export { mapLayerState } from "./mapLayerState";
export type { MapLayerState } from "./mapLayerState";
export { sameMapZoom } from "./mapView";
export type { MapTierState } from "./mapTier";

/** Switch from heat cells to individual pins when the viewport is this small or smaller. */
export const PIN_VIEW_MAX_SQ_KM = 100;

/** Above this viewport area, bin by prefecture instead of municipality. */
export const PREFECTURE_HEAT_MIN_AREA_SQ_KM = 55_000;

/** Very wide views use macro-region (地方) bins. */
export const MACRO_HEAT_MIN_AREA_SQ_KM = 1_000_000;

/** Hysteresis — zooming in leaves macro when area drops below this. */
export const MACRO_HEAT_OFF_MIN_SQ_KM = 900_000;
/** Hysteresis — zooming out enters macro when area exceeds this. */
export const MACRO_HEAT_ON_MAX_SQ_KM = 1_100_000;

/** Hysteresis — zooming in leaves prefecture when area drops below this. */
export const PREFECTURE_HEAT_OFF_MIN_SQ_KM = 45_000;
/** Hysteresis — zooming out leaves municipality when area exceeds this. */
export const PREFECTURE_HEAT_ON_MAX_SQ_KM = 55_000;

export interface DensityBucket {
  min: number;
  max: number;
  color: string;
  label: string;
}

/** Zero-report land — translucent light green over the dark basemap. */
export const ZERO_COUNT_COLOR = "#86efac";
/** Japan land while area-counts have not arrived. Never the zero-report green. */
export const UNLOADED_LAND_COLOR = "#1e293b";
/** Heat cell count before the nationwide payload is ready. */
export const COUNT_PENDING = -1;

/** Google Weather–style AQI ramp: light green → dark green → yellow → orange → red. */
export const DENSITY_BUCKETS: DensityBucket[] = [
  { min: 0, max: 0, color: ZERO_COUNT_COLOR, label: "zero" },
  { min: 1, max: 10, color: "#16a34a", label: "1_10" },
  { min: 11, max: 100, color: "#facc15", label: "11_100" },
  { min: 101, max: 1000, color: "#f97316", label: "101_1000" },
  { min: 1001, max: 10000, color: "#ef4444", label: "1001_10000" },
  { min: 10001, max: Infinity, color: "#991b1b", label: "10000plus" },
];

export type HeatCellLayer = "macro" | "prefecture" | "municipality";

/** Lightweight heat bin — polygon geometry loaded from bundled boundaries at render time. */
export interface HeatCell {
  id: string;
  layer: HeatCellLayer;
  count: number;
  color: string;
}

export interface MapPoint {
  latitude: number;
  longitude: number;
}

/** Approximate visible map area in square kilometres. */
export function viewportAreaSqKm(view: MapRegionView): number {
  const latKm = view.latitudeDelta * 111.32;
  const lngKm = view.longitudeDelta * 111.32 * Math.cos((view.latitude * Math.PI) / 180);
  return Math.abs(latKm * lngKm);
}

/**
 * Pins replace municipality heat when one municipality covers half the screen.
 * The same 50% sends the map back to municipality heat on the way out.
 */
export const PIN_MODE_ON_MAX_SQ_KM = 12;
export const PIN_MODE_OFF_MIN_SQ_KM = 12;

export function shouldShowPins(view: MapRegionView): boolean {
  return resolveMapTier({ heat: "municipality", pins: false }, view).pins;
}

/** Street tiles on and off at the same 50% municipality coverage. */
export function nextPinMode(_currentPinMode: boolean, view: MapRegionView): boolean {
  return resolveMapTier({ heat: "municipality", pins: false }, view).pins;
}

export function countToColor(count: number): string {
  if (count <= 0) return DENSITY_BUCKETS[0].color;
  if (count <= 10) return DENSITY_BUCKETS[1].color;
  if (count <= 100) return DENSITY_BUCKETS[2].color;
  if (count <= 1000) return DENSITY_BUCKETS[3].color;
  if (count <= 10000) return DENSITY_BUCKETS[4].color;
  return DENSITY_BUCKETS[5].color;
}

function nearestPrefectureForPoint(point: MapPoint) {
  let best = JAPAN_PREFECTURES[0]!;
  let bestDistance = Infinity;
  for (const prefecture of JAPAN_PREFECTURES) {
    const d = distanceMeters(point, prefecture);
    if (d < bestDistance) {
      bestDistance = d;
      best = prefecture;
    }
  }
  return best;
}

function prefectureForPoint(point: MapPoint) {
  const code = prefectureCodeForPoint(point);
  if (code) {
    const match = JAPAN_PREFECTURES.find((p) => p.code === code);
    if (match) return match;
  }
  return nearestPrefectureForPoint(point);
}

function municipalityForPoint(point: MapPoint) {
  const code = municipalityCodeForPoint(point);
  if (code) {
    const city = getCity(code);
    if (city) return city;
  }
  return nearestMunicipality(point);
}

/** Prefecture polygon overlays for all-Japan (or other very wide) views. */
export function buildPrefectureHeatCells(reports: MapPoint[]): HeatCell[] {
  const counts = new Map<string, number>();
  for (const report of reports) {
    const prefecture = prefectureForPoint(report);
    counts.set(prefecture.code, (counts.get(prefecture.code) ?? 0) + 1);
  }

  const cells: HeatCell[] = [];
  for (const prefecture of JAPAN_PREFECTURES) {
    if (!getPrefectureBoundary(prefecture.code)) continue;
    const count = counts.get(prefecture.code) ?? 0;
    cells.push({
      id: prefecture.code,
      layer: "prefecture",
      count,
      color: countToColor(count),
    });
  }
  return cells;
}

/** Municipality polygon overlays — same units as the region picker. */
export function buildMunicipalityHeatCells(reports: MapPoint[], view: MapRegionView): HeatCell[] {
  const counts = new Map<string, number>();
  for (const report of reports) {
    const city = municipalityForPoint(report);
    counts.set(city.code, (counts.get(city.code) ?? 0) + 1);
  }

  const cells: HeatCell[] = [];
  for (const code of municipalityCodesInView(view)) {
    if (!getMunicipalityBoundary(code)) continue;
    const count = counts.get(code) ?? 0;
    cells.push({
      id: code,
      layer: "municipality",
      count,
      color: countToColor(count),
    });
  }
  return cells;
}

export function usesPrefectureHeat(view: MapRegionView): boolean {
  return viewportAreaSqKm(view) >= PREFECTURE_HEAT_MIN_AREA_SQ_KM;
}

export function usesMacroHeat(view: MapRegionView): boolean {
  return viewportAreaSqKm(view) >= MACRO_HEAT_MIN_AREA_SQ_KM;
}

/**
 * Heat from what fills the screen, ignoring the tier already on screen.
 * One region covering half the view opens prefectures.
 * One prefecture covering half the view opens municipalities.
 */
export function heatLayerForView(view: MapRegionView): HeatCellLayer {
  return resolveMapTier({ heat: "macro", pins: false }, view).heat;
}

/**
 * Heat tier is a pure function of the camera. Pan at a fixed zoom does not
 * retier — see {@link sameMapZoom} in DashboardScreen.
 */
export function nextHeatLayer(_current: HeatCellLayer, view: MapRegionView): HeatCellLayer {
  return resolveMapTier({ heat: "macro", pins: false }, view).heat;
}

export interface TierCoverage {
  region: number;
  prefecture: number;
  municipality: number;
  heat: HeatCellLayer;
  pins: boolean;
}

/** Coverage of the largest region, prefecture, and municipality, plus the tier that follows. */
export function tierCoverage(view: MapRegionView): TierCoverage {
  return {
    region: maxRegionCoverage(view),
    prefecture: maxPrefectureCoverage(view),
    municipality: maxMunicipalityCoverage(view),
    heat: heatLayerForView(view),
    pins: shouldShowPins(view),
  };
}

/**
 * Borders, fill, and labels follow the stored zoom-locked tier.
 * Do not re-evaluate coverage here — a sideways pan must not drop
 * municipalities back to prefectures.
 */
export function effectiveHeatLayer(stored: HeatCellLayer, _view: MapRegionView): HeatCellLayer {
  return stored;
}

function reportCountsForLayer(reports: MapPoint[], layer: HeatCellLayer): Map<string, number> {
  const counts = new Map<string, number>();
  for (const report of reports) {
    if (layer === "macro") {
      const prefecture = prefectureForPoint(report);
      const macro = macroRegionForPrefecture(prefecture.code);
      if (macro) counts.set(macro.code, (counts.get(macro.code) ?? 0) + 1);
    } else if (layer === "prefecture") {
      const prefecture = prefectureForPoint(report);
      counts.set(prefecture.code, (counts.get(prefecture.code) ?? 0) + 1);
    } else {
      const city = municipalityForPoint(report);
      counts.set(city.code, (counts.get(city.code) ?? 0) + 1);
    }
  }
  return counts;
}

/** Client-side heat aggregates (fallback when /heatmap is unavailable). */
export function heatAggregatesFromReports(
  reports: MapPoint[],
  view: MapRegionView,
  layer: HeatCellLayer,
): HeatAggregateCell[] {
  const counts = reportCountsForLayer(reports, layer);
  return heatCellsForLayer(counts, layer, view).map((cell) => ({
    regionId: cell.id,
    count: cell.count,
  }));
}

/** Prefecture polygons when zoomed out; municipality polygons otherwise. */
export function buildHeatCellsForView(reports: MapPoint[], view: MapRegionView): HeatCell[] {
  const layer = heatLayerForView(view);
  return heatCellsForLayer(reportCountsForLayer(reports, layer), layer, view);
}

export type HeatApiLayer = HeatCellLayer;

/** Server heat-map layer — mirrors the stable client heat tier. */
export function heatApiLayerForView(view: MapRegionView): HeatApiLayer {
  return heatLayerForView(view);
}

export interface HeatAggregateCell {
  regionId: string;
  count: number;
}

function paintedCount(
  counts: Map<string, number>,
  id: string,
  countsLoaded: boolean,
): { count: number; color: string } {
  if (!countsLoaded) {
    return { count: COUNT_PENDING, color: UNLOADED_LAND_COLOR };
  }
  const count = counts.get(id) ?? 0;
  return { count, color: countToColor(count) };
}

function heatCellsForLayer(
  counts: Map<string, number>,
  layer: HeatCellLayer,
  view: MapRegionView,
  countsLoaded = true,
): HeatCell[] {
  if (layer === "macro") {
    return MACRO_REGIONS.map((macro) => ({
      id: macro.code,
      layer: "macro" as const,
      ...paintedCount(counts, macro.code, countsLoaded),
    }));
  }
  if (layer === "prefecture") {
    const cells: HeatCell[] = [];
    for (const code of prefectureCodesInView(view)) {
      if (!getPrefectureBoundary(code)) continue;
      cells.push({
        id: code,
        layer: "prefecture",
        ...paintedCount(counts, code, countsLoaded),
      });
    }
    return cells;
  }
  const cells: HeatCell[] = [];
  for (const code of municipalityCodesInView(view)) {
    if (!getMunicipalityBoundary(code)) continue;
    cells.push({
      id: code,
      layer: "municipality",
      ...paintedCount(counts, code, countsLoaded),
    });
  }
  return cells;
}

/** Nationwide rollups are tiny (9 + 47 + occupied municipalities) — prefetch all three. */
export const NATIONWIDE_HEAT_LAYERS: HeatCellLayer[] = ["macro", "prefecture", "municipality"];

/**
 * One nationwide municipality payload is enough: prefecture and region counts
 * are sums of those cells. Zoom/pan never hits the heatmap API.
 */
export function rollupMunicipalityHeat(
  cells: HeatAggregateCell[],
): Record<HeatCellLayer, HeatAggregateCell[]> {
  const prefecture = new Map<string, number>();
  const macro = new Map<string, number>();
  for (const cell of cells) {
    const pref = prefectureCodeForMunicipality(cell.regionId);
    if (!pref) continue;
    prefecture.set(pref, (prefecture.get(pref) ?? 0) + cell.count);
    const region = macroRegionForPrefecture(pref);
    if (region) macro.set(region.code, (macro.get(region.code) ?? 0) + cell.count);
  }
  const toCells = (counts: Map<string, number>): HeatAggregateCell[] =>
    [...counts.entries()].map(([regionId, count]) => ({ regionId, count }));
  return {
    municipality: cells,
    prefecture: toCells(prefecture),
    macro: toCells(macro),
  };
}

/** Drop leftover cells from another tier. Every municipality ring is preloaded. */
export function overlayCellsForDisplay<T extends { layer: HeatCellLayer }>(
  displayLayer: HeatCellLayer,
  cells: T[],
): T[] {
  return cells.filter((cell) => cell.layer === displayLayer);
}

/**
 * Polygon fill and place labels always share `displayLayer`. Stale municipality
 * cells cannot keep a region name ("Kanto") on screen, and cannot keep Ibaraki
 * floating after the camera has already left municipality tier.
 */
export function alignedHeatOverlay<T extends { layer: HeatCellLayer }>(
  displayLayer: HeatCellLayer,
  cells: T[],
): { layer: HeatCellLayer; cells: T[] } {
  return { layer: displayLayer, cells: overlayCellsForDisplay(displayLayer, cells) };
}

/** Builds polygon heat cells from server pre-aggregated counts. */
export function heatCellsFromAggregates(
  aggregates: HeatAggregateCell[],
  view: MapRegionView,
  layer: HeatCellLayer = heatLayerForView(view),
  countsLoaded = true,
): HeatCell[] {
  const counts = new Map(aggregates.map((c) => [c.regionId, c.count]));
  return heatCellsForLayer(counts, layer, view, countsLoaded);
}

/** Cache / request identity for one issue filter, tier, and time cutoff. */
export function heatQueryKey(
  issueFilter: string,
  layer: string,
  since: string | undefined,
): string {
  return `${issueFilter}:${layer}:${since ?? "all"}`;
}

export function resolveHeatAggregatesForLayer(
  displayLayer: HeatCellLayer,
  heatState: { layer: HeatCellLayer; cells: HeatAggregateCell[]; key?: string; ready?: boolean },
  options: {
    cacheKey: string;
    cache: Map<string, HeatAggregateCell[]>;
    reports: MapPoint[];
    view: MapRegionView;
  },
): HeatAggregateCell[] {
  const keyOk = heatState.key === undefined || heatState.key === options.cacheKey;
  // A settled fetch may legitimately be empty (this time range or layer has no
  // incidents). Treating that as "not loaded" painted another query's counts.
  if (keyOk && heatState.layer === displayLayer && heatState.ready) {
    return heatState.cells;
  }
  if (keyOk && heatState.layer === displayLayer && heatState.cells.length > 0) {
    return heatState.cells;
  }
  const cached = options.cache.get(options.cacheKey);
  if (cached) return cached;
  // Never point-in-polygon the report list on zoom. Nationwide rollups are
  // tiny and cached; a miss stays empty until the fetch lands.
  return [];
}
