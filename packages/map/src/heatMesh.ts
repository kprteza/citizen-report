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
import { getLoadedRegions } from "./regions/boundaries/regionLoad";
import { macroFillRings } from "./regions/boundaries/prefectureDisplay";
import type { CompactRing, MapCoordinate } from "./regions/boundaries/types";

/**
 * Rendered MapLibre mesh keeps every TopoJSON / Geoshape N03 vertex.
 * Hit-test `EVALUATE_SHEET_SRC` still strides rings in `liveTierStandalone`.
 * MapLibre `tolerance` (tile pixels) simplifies at z3.5; native rings remain.
 */
export const HEAT_MESH_COORD_DECIMALS = 5;
export const HEAT_MESH_MAX_BYTES = 22_000_000;
/** Skip sub-pixel lake/islet strokes (~9 km) at national zoom. Fill still keeps the ring. */
export const HEAT_MESH_STROKE_MIN_DEG = 0.08;
export const HEAT_MESH_PREFECTURE_STROKE_MIN_DEG = 0.02;
export const HEAT_MESH_MUNICIPALITY_STROKE_MIN_DEG = 0;

export function heatStrokeMinDeg(layer: HeatCellLayer): number {
  if (layer === "macro") return HEAT_MESH_STROKE_MIN_DEG;
  if (layer === "prefecture") return HEAT_MESH_PREFECTURE_STROKE_MIN_DEG;
  return HEAT_MESH_MUNICIPALITY_STROKE_MIN_DEG;
}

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

function signedArea(ring: [number, number][]): number {
  let area = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const a = ring[i]!;
    const b = ring[i + 1]!;
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area / 2;
}

interface RingBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  dx: number;
  dy: number;
}

function ringBbox(ring: [number, number][]): RingBox {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of ring) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { minX, maxX, minY, maxY, dx: maxX - minX, dy: maxY - minY };
}

function pointInBox(pt: [number, number], box: RingBox): boolean {
  return pt[0] >= box.minX && pt[0] <= box.maxX && pt[1] >= box.minY && pt[1] <= box.maxY;
}

function pointInRing(pt: [number, number], ring: [number, number][]): boolean {
  const x = pt[0];
  const y = pt[1];
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length - 1; j = i++) {
    const xi = ring[i]![0];
    const yi = ring[i]![1];
    const xj = ring[j]![0];
    const yj = ring[j]![1];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-18) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

interface AssembledPoly {
  exterior: [number, number][];
  holes: [number, number][][];
}

interface AssembledPolyIndexed extends AssembledPoly {
  box: RingBox;
  holeBoxes: RingBox[];
}

/** Nest lake rings as holes; keep islands as extra exteriors. */
export function assembleHeatPolygons(rings: [number, number][][]): AssembledPoly[] {
  const usable: Array<{ ring: [number, number][]; box: RingBox; area: number }> = [];
  for (const ring of rings) {
    if (ring.length < 4) continue;
    const box = ringBbox(ring);
    if (box.dx <= 1e-5 && box.dy <= 1e-5) continue;
    usable.push({ ring, box, area: Math.abs(signedArea(ring)) });
  }
  usable.sort((a, b) => b.area - a.area);
  const polygons: AssembledPolyIndexed[] = [];
  for (const { ring, box } of usable) {
    const seed = ring[0]!;
    let host: AssembledPolyIndexed | null = null;
    for (const poly of polygons) {
      if (!pointInBox(seed, poly.box)) continue;
      if (!pointInRing(seed, poly.exterior)) continue;
      let insideHole = false;
      for (let h = 0; h < poly.holes.length; h++) {
        if (!pointInBox(seed, poly.holeBoxes[h]!)) continue;
        if (pointInRing(seed, poly.holes[h]!)) {
          insideHole = true;
          break;
        }
      }
      if (insideHole) continue;
      host = poly;
    }
    if (host) {
      host.holes.push(ring);
      host.holeBoxes.push(box);
    } else {
      polygons.push({ exterior: ring, holes: [], box, holeBoxes: [] });
    }
  }
  return polygons.map((poly) => ({ exterior: poly.exterior, holes: poly.holes }));
}

export function strokeExteriors(
  polygons: AssembledPoly[],
  minDeg: number = HEAT_MESH_STROKE_MIN_DEG,
): [number, number][][] {
  return polygons
    .map((poly) => poly.exterior)
    .filter((ring) => {
      if (minDeg <= 0) return true;
      const box = ringBbox(ring);
      return Math.max(box.dx, box.dy) >= minDeg;
    });
}

function ringsToGeometry(
  rings: Array<CompactRing | MapCoordinate[]>,
  layer: HeatCellLayer,
  includeStroke: boolean,
): {
  fill: GeoJSON.MultiPolygon | null;
  stroke: GeoJSON.MultiLineString | null;
} {
  const lngLat = rings.map((ring) => ringToLngLat(ring)).filter((ring) => ring.length >= 4);
  const polygons = assembleHeatPolygons(lngLat);
  const fillCoords = polygons.map((poly) => [poly.exterior, ...poly.holes]);
  const strokeCoords = includeStroke ? strokeExteriors(polygons, heatStrokeMinDeg(layer)) : [];
  return {
    fill: fillCoords.length ? { type: "MultiPolygon", coordinates: fillCoords } : null,
    stroke: strokeCoords.length ? { type: "MultiLineString", coordinates: strokeCoords } : null,
  };
}

function featuresFor(
  code: string,
  layer: HeatCellLayer,
  rings: Array<CompactRing | MapCoordinate[]>,
  includeStroke: boolean,
): GeoJsonFC["features"] {
  const geom = ringsToGeometry(rings, layer, includeStroke);
  const out: GeoJsonFC["features"] = [];
  if (geom.fill) {
    out.push({
      type: "Feature",
      id: code,
      properties: { id: code, code, layer, role: "fill" },
      geometry: geom.fill,
    });
  }
  if (geom.stroke) {
    out.push({
      type: "Feature",
      id: `${code}:stroke`,
      properties: { id: `${code}:stroke`, code: `${code}:stroke`, layer, role: "stroke" },
      geometry: geom.stroke,
    });
  }
  return out;
}

const fullMeshCache = new Map<string, { sig: number; fc: GeoJsonFC }>();
const fillMeshCache = new Map<string, { sig: number; fc: GeoJsonFC }>();

function layerSignature(layer: HeatCellLayer): number {
  if (layer === "macro") {
    return Object.keys(getLoadedRegions()).length;
  }
  if (layer === "prefecture") {
    let count = 0;
    for (const pref of JAPAN_PREFECTURES) {
      if (getPrefectureBoundary(pref.code)) count += 1;
    }
    return count;
  }
  let count = 0;
  for (const city of JAPAN_CITIES) {
    if (getMunicipalityBoundary(city.code)) count += 1;
  }
  return count;
}

function buildLayerMesh(layer: HeatCellLayer, includeStroke: boolean): GeoJsonFC {
  const cache = includeStroke ? fullMeshCache : fillMeshCache;
  const sig = layerSignature(layer);
  const cached = cache.get(layer);
  if (cached && cached.sig === sig) return cached.fc;

  const features: GeoJsonFC["features"] = [];
  if (layer === "macro") {
    for (const region of MACRO_REGIONS) {
      features.push(...featuresFor(region.code, layer, macroFillRings(region.code), includeStroke));
    }
  } else if (layer === "prefecture") {
    for (const pref of JAPAN_PREFECTURES) {
      const shape = getPrefectureBoundary(pref.code);
      if (!shape) continue;
      features.push(...featuresFor(pref.code, layer, shape.rings, includeStroke));
    }
  } else {
    for (const city of JAPAN_CITIES) {
      const shape = getMunicipalityBoundary(city.code);
      if (!shape) continue;
      features.push(...featuresFor(city.code, layer, shape.rings, includeStroke));
    }
  }
  const fc: GeoJsonFC = features.length ? { type: "FeatureCollection", features } : EMPTY_FC;
  cache.set(layer, { sig, fc });
  return fc;
}

/** Nationwide heat polygons (fill + stroke). Upload once; never `setData` again on pan/zoom. */
export function heatLayerMeshGeoJSON(layer: HeatCellLayer): GeoJsonFC {
  return buildLayerMesh(layer, true);
}

/** Fill-only nationwide heat polygons (~50% smaller for RN WebView bridge; WebView derives strokes). */
export function heatLayerFillMeshGeoJSON(layer: HeatCellLayer): GeoJsonFC {
  return buildLayerMesh(layer, false);
}

export function heatFillFeatures(fc: GeoJsonFC): GeoJsonFC["features"] {
  return fc.features.filter((feat) => feat.properties.role !== "stroke");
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
