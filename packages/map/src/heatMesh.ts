import type { HeatCellLayer } from "./mapDensity";
import type { GeoJsonFC } from "./maplibreGeo";
import { EMPTY_FC } from "./maplibreGeo";
import { JAPAN_PREFECTURES } from "./regions/catalog";
import { JAPAN_CITIES } from "./regions/cities";
import { MACRO_REGIONS } from "./regions/macroRegions";
import {
  getMunicipalityBoundary,
  getPrefectureBoundary,
} from "./regions/boundaries";
import { macroFillRings } from "./regions/boundaries/prefectureDisplay";
import type { CompactRing, MapCoordinate } from "./regions/boundaries/types";

/**
 * Rendered MapLibre mesh keeps every TopoJSON / Geoshape N03 vertex.
 * Hit-test `EVALUATE_SHEET_SRC` still strides rings in `liveTierStandalone`.
 */
export const HEAT_MESH_COORD_DECIMALS = 5;
export const HEAT_MESH_MAX_BYTES = 12_000_000;

const COORD_FACTOR = 10 ** HEAT_MESH_COORD_DECIMALS;

function roundCoord(n: number): number {
  return Math.round(n * COORD_FACTOR) / COORD_FACTOR;
}

function ringToLngLat(ring: CompactRing | MapCoordinate[]): [number, number][] {
  const sampled: [number, number][] = [];
  for (let i = 0; i < ring.length; i++) {
    const pt = ring[i]!;
    const lngLat: [number, number] = Array.isArray(pt)
      ? [roundCoord(pt[1]), roundCoord(pt[0])]
      : [roundCoord(pt.longitude), roundCoord(pt.latitude)];
    const prev = sampled[sampled.length - 1];
    if (prev && prev[0] === lngLat[0] && prev[1] === lngLat[1]) continue;
    sampled.push(lngLat);
  }
  if (!sampled.length) return sampled;
  const first = sampled[0]!;
  const last = sampled[sampled.length - 1]!;
  if (first[0] !== last[0] || first[1] !== last[1]) sampled.push([first[0], first[1]]);
  return sampled;
}

function ringsToMultiPolygon(rings: Array<CompactRing | MapCoordinate[]>): GeoJsonFC["features"][number]["geometry"] | null {
  const coords = rings
    .filter((ring) => ring.length >= 3)
    .map((ring) => [ringToLngLat(ring)])
    .filter((poly) => poly[0]!.length >= 4);
  if (!coords.length) return null;
  return { type: "MultiPolygon", coordinates: coords };
}

function feature(
  code: string,
  layer: HeatCellLayer,
  rings: Array<CompactRing | MapCoordinate[]>,
): GeoJsonFC["features"][number] | null {
  const geometry = ringsToMultiPolygon(rings);
  if (!geometry) return null;
  return {
    type: "Feature",
    id: code,
    properties: { id: code, code, layer },
    geometry,
  };
}

/** Nationwide heat polygons. Upload once; never `setData` again on pan/zoom. */
export function heatLayerMeshGeoJSON(layer: HeatCellLayer): GeoJsonFC {
  const features: GeoJsonFC["features"] = [];
  if (layer === "macro") {
    for (const region of MACRO_REGIONS) {
      const feat = feature(region.code, layer, macroFillRings(region.code));
      if (feat) features.push(feat);
    }
  } else if (layer === "prefecture") {
    for (const pref of JAPAN_PREFECTURES) {
      const shape = getPrefectureBoundary(pref.code);
      if (!shape) continue;
      const feat = feature(pref.code, layer, shape.rings);
      if (feat) features.push(feat);
    }
  } else {
    for (const city of JAPAN_CITIES) {
      const shape = getMunicipalityBoundary(city.code);
      if (!shape) continue;
      const feat = feature(city.code, layer, shape.rings);
      if (feat) features.push(feat);
    }
  }
  return features.length ? { type: "FeatureCollection", features } : EMPTY_FC;
}

/** `{ areaCode: count }` for `setFeatureState`. Drops pending (`count < 0`) and zeros. */
export function heatCountStateMap(cells: Array<{ id: string; count: number }>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const cell of cells) {
    if (cell.count <= 0) continue;
    out[cell.id] = cell.count;
  }
  return out;
}

/** Nationwide rollup has arrived (zeros omitted) vs still COUNT_PENDING. */
export function heatCountsAreReady(cells: Array<{ count: number }>): boolean {
  return cells.some((cell) => cell.count >= 0);
}

export interface HeatCountApplyPlan {
  /** Mesh is not on the GPU yet — hold counts and replay after `setHeatMesh`. */
  stash: boolean;
  /** `map.removeFeatureState({ source })` before writing the new filter's counts. */
  clearSourceState: boolean;
  /** Switch fill-color to coalesce `null` → 0 → `#86efac`. */
  paintLoaded: boolean;
}

export function heatCountApplyPlan(meshReady: boolean, countsReady: boolean): HeatCountApplyPlan {
  if (!meshReady) {
    return { stash: true, clearSourceState: false, paintLoaded: false };
  }
  if (!countsReady) {
    return { stash: false, clearSourceState: false, paintLoaded: false };
  }
  return { stash: false, clearSourceState: true, paintLoaded: true };
}
