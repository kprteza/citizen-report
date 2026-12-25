import type { HeatCellLayer } from "./mapDensity";
import { sameMapZoom, type MapRegionView } from "./mapView";
import { mapLayerState } from "./mapLayerState";
import { JAPAN_PREFECTURES } from "./regions/catalog";
import {
  getMunicipalityBoundary,
  getPrefectureBoundary,
  prefectureBoundariesLoaded,
} from "./regions/boundaries";
import { prefectureMainLandmassBbox } from "./viewportCoverage";
import { MACRO_REGIONS } from "./regions/macroRegions";
import { macroFillRings } from "./regions/boundaries/prefectureDisplay";
import { JAPAN_CITIES } from "./regions/cities";

export type LiveBox = [number, number, number, number];
export type LiveRing = [number, number][];

export interface LivePref {
  code: string;
  bbox: LiveBox;
  mainBox: LiveBox;
  rings: LiveRing[];
}

export interface LiveMacro {
  code: string;
  bbox: LiveBox;
  rings: LiveRing[];
}

export interface LiveMuni {
  bbox: LiveBox;
}

export interface LiveTierPayload {
  prefs: LivePref[];
  macros: LiveMacro[];
  munis: LiveMuni[];
  prefsReady: boolean;
}

/** Hit-test payload only — rendered heat GeoJSON keeps every N03 vertex. */
const RING_POINTS = 32;
const MAX_PREF_RINGS = 1;
const MAX_MACRO_RINGS = 6;
/** Stay under Android WebView Binder / `MAPLIBRE_INJECT_CHUNK` (400 KB). */
export const LIVE_TIER_PAYLOAD_MAX_BYTES = 320_000;

function ringShoelace(ring: LiveRing): number {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const [lat1, lng1] = ring[i]!;
    const [lat2, lng2] = ring[(i + 1) % ring.length]!;
    area += lng1 * lat2 - lng2 * lat1;
  }
  return Math.abs(area) / 2;
}

function pickLargestRings(rings: LiveRing[], maxRings: number): LiveRing[] {
  return rings
    .filter((ring) => ring.length >= 3)
    .map((ring) => ({ ring, area: ringShoelace(ring) }))
    .sort((a, b) => b.area - a.area)
    .slice(0, maxRings)
    .map((item) => strideRing(item.ring, RING_POINTS));
}

function bboxOfRings(rings: LiveRing[]): LiveBox {
  let minLat = 90;
  let maxLat = -90;
  let minLng = 180;
  let maxLng = -180;
  for (const ring of rings) {
    for (const [lat, lng] of ring) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
    }
  }
  return [minLat, minLng, maxLat, maxLng];
}

function roundCoord(n: number): number {
  return Math.round(n * 1e3) / 1e3;
}

function strideRing(ring: LiveRing, maxPts: number): LiveRing {
  const sampled: LiveRing = [];
  if (ring.length <= maxPts) {
    for (const [lat, lng] of ring) sampled.push([roundCoord(lat), roundCoord(lng)]);
    return sampled;
  }
  const step = ring.length / maxPts;
  for (let i = 0; i < maxPts; i++) {
    const [lat, lng] = ring[Math.min(ring.length - 1, Math.floor(i * step))]!;
    sampled.push([roundCoord(lat), roundCoord(lng)]);
  }
  return sampled;
}

/**
 * Pure camera → sheet. Keep this aligned with `EVALUATE_SHEET_SRC`
 * (Hermes `Function#toString()` cannot be injected into the WebView).
 */
export function evaluateSheetFromPayload(
  view: MapRegionView,
  payload: LiveTierPayload,
): { heat: HeatCellLayer; street: boolean } {
  const enter = 0.5;
  const south = view.latitude - view.latitudeDelta / 2;
  const north = view.latitude + view.latitudeDelta / 2;
  const west = view.longitude - view.longitudeDelta / 2;
  const east = view.longitude + view.longitudeDelta / 2;
  const viewArea =
    Math.abs(view.latitudeDelta * 111.32) *
    Math.abs(view.longitudeDelta * 111.32 * Math.cos((view.latitude * Math.PI) / 180));

  function project(lat: number, lng: number) {
    return {
      x: lng * 111.32 * Math.cos((view.latitude * Math.PI) / 180),
      y: lat * 111.32,
    };
  }
  const n = project(north, view.longitude).y;
  const s = project(south, view.longitude).y;
  const e = project(view.latitude, east).x;
  const w = project(view.latitude, west).x;

  function shoelace(points: { x: number; y: number }[]) {
    let area = 0;
    for (let i = 0; i < points.length; i++) {
      const next = points[(i + 1) % points.length]!;
      const cur = points[i]!;
      area += cur.x * next.y - next.x * cur.y;
    }
    return Math.abs(area) / 2;
  }
  function clip(
    poly: { x: number; y: number }[],
    inside: (p: { x: number; y: number }) => boolean,
    cross: (a: { x: number; y: number }, b: { x: number; y: number }) => { x: number; y: number },
  ) {
    const out: { x: number; y: number }[] = [];
    for (let i = 0; i < poly.length; i++) {
      const current = poly[i]!;
      const previous = poly[(i + poly.length - 1) % poly.length]!;
      const currentIn = inside(current);
      const previousIn = inside(previous);
      if (currentIn) {
        if (!previousIn) out.push(cross(previous, current));
        out.push(current);
      } else if (previousIn) {
        out.push(cross(previous, current));
      }
    }
    return out;
  }
  function clipToRect(poly: { x: number; y: number }[]) {
    const lerp = (a: { x: number; y: number }, b: { x: number; y: number }, t: number) => ({
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
    });
    let next = clip(poly, (p) => p.x >= w, (a, b) => lerp(a, b, (w - a.x) / (b.x - a.x || 1e-9)));
    next = clip(next, (p) => p.x <= e, (a, b) => lerp(a, b, (e - a.x) / (b.x - a.x || 1e-9)));
    next = clip(next, (p) => p.y >= s, (a, b) => lerp(a, b, (s - a.y) / (b.y - a.y || 1e-9)));
    return clip(next, (p) => p.y <= n, (a, b) => lerp(a, b, (n - a.y) / (b.y - a.y || 1e-9)));
  }
  function bboxFraction(bbox: LiveBox) {
    if (viewArea <= 0) return 0;
    const latSpan = Math.max(0, Math.min(north, bbox[2]) - Math.max(south, bbox[0]));
    const lngSpan = Math.max(0, Math.min(east, bbox[3]) - Math.max(west, bbox[1]));
    const mid = (Math.max(south, bbox[0]) + Math.min(north, bbox[2])) / 2;
    const overlap = latSpan * 111.32 * lngSpan * 111.32 * Math.cos((mid * Math.PI) / 180);
    return overlap / viewArea;
  }
  function bboxFullyInside(bbox: LiveBox) {
    const eps = 1e-7;
    return (
      bbox[0] >= south - eps &&
      bbox[2] <= north + eps &&
      bbox[1] >= west - eps &&
      bbox[3] <= east + eps
    );
  }
  function landAndBox(rings: LiveRing[]) {
    let land = 0;
    let bboxArea = 0;
    const rectW = e - w;
    const rectH = n - s;
    if (rectW <= 0 || rectH <= 0 || viewArea <= 0) return { land: 0, box: 0 };
    for (const ring of rings) {
      const projected = ring.map(([lat, lng]) => project(lat, lng));
      const clipped = clipToRect(projected);
      if (clipped.length < 2) continue;
      if (clipped.length >= 3) land += shoelace(clipped) / viewArea;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const point of clipped) {
        if (point.x < minX) minX = point.x;
        if (point.x > maxX) maxX = point.x;
        if (point.y < minY) minY = point.y;
        if (point.y > maxY) maxY = point.y;
      }
      const ringBox = Math.min(1, (maxY - minY) / rectH) * Math.min(1, (maxX - minX) / rectW);
      if (ringBox > bboxArea) bboxArea = ringBox;
    }
    return { land, box: bboxArea };
  }

  let region = 0;
  for (const macro of payload.macros) {
    if (bboxFraction(macro.bbox) <= 0) continue;
    const fp = landAndBox(macro.rings);
    const covered = Math.max(fp.land, fp.box);
    if (covered > region) region = covered;
  }

  let prefLand = 0;
  if (payload.prefsReady) {
    for (const pref of payload.prefs) {
      if (bboxFraction(pref.bbox) <= 0) continue;
      const land = landAndBox(pref.rings).land;
      if (land > prefLand) prefLand = land;
    }
  }

  let solo = 0;
  if (payload.prefsReady) {
    const full: LivePref[] = [];
    for (const pref of payload.prefs) {
      if (bboxFullyInside(pref.mainBox)) full.push(pref);
    }
    if (full.length >= 2) solo = 0;
    else {
      let focus: LivePref | undefined;
      for (const pref of payload.prefs) {
        const box = pref.mainBox;
        if (
          view.latitude >= box[0] &&
          view.latitude <= box[2] &&
          view.longitude >= box[1] &&
          view.longitude <= box[3]
        ) {
          focus = pref;
          break;
        }
      }
      if (focus) {
        const box = focus.mainBox;
        const inside =
          view.latitudeDelta + 1e-7 < (box[2] - box[0]) * 1.2 &&
          view.longitudeDelta + 1e-7 < (box[3] - box[1]) * 1.2;
        if (inside || bboxFraction(box) >= 0.35) solo = 1;
      }
    }
  }

  let heat: HeatCellLayer;
  if (prefLand >= enter || solo >= enter) heat = "municipality";
  else if (region >= enter) heat = "prefecture";
  else heat = "macro";

  let muni = 0;
  if (heat === "municipality") {
    for (const city of payload.munis) {
      const frac = bboxFraction(city.bbox);
      if (frac > muni) muni = frac;
    }
  }
  const street = heat === "municipality" && muni >= enter;
  return { heat, street };
}

export function buildLiveTierPayload(): LiveTierPayload {
  const prefs: LivePref[] = [];
  for (const pref of JAPAN_PREFECTURES) {
    const shape = getPrefectureBoundary(pref.code);
    const main = prefectureMainLandmassBbox(pref.code);
    if (!shape || !main) continue;
    prefs.push({
      code: pref.code,
      bbox: shape.bbox,
      mainBox: main,
      rings: pickLargestRings(shape.rings, MAX_PREF_RINGS),
    });
  }
  const macros: LiveMacro[] = MACRO_REGIONS.map((region) => {
    const raw = macroFillRings(region.code).map(
      (ring) => ring.map((point) => [point.latitude, point.longitude] as [number, number]),
    );
    return {
      code: region.code,
      bbox: bboxOfRings(raw),
      rings: pickLargestRings(raw, MAX_MACRO_RINGS),
    };
  });
  const munis: LiveMuni[] = [];
  for (const city of JAPAN_CITIES) {
    const shape = getMunicipalityBoundary(city.code);
    if (shape) munis.push({ bbox: shape.bbox });
  }
  return {
    prefs,
    macros,
    munis,
    prefsReady: prefectureBoundariesLoaded() && prefs.length >= 40,
  };
}

/** Append municipality bboxes as they load so street handoff can evaluate locally. */
export function liveMuniBoxesFromCodes(codes: string[]): LiveMuni[] {
  const munis: LiveMuni[] = [];
  for (const code of codes) {
    const shape = getMunicipalityBoundary(code);
    if (shape) munis.push({ bbox: shape.bbox });
  }
  return munis;
}

/** Canonical sheet for the web MapLibre host (full rings in-process). */
export function liveHeatSheet(view: MapRegionView): { heat: HeatCellLayer; street: boolean } {
  const state = mapLayerState(view);
  return { heat: state.heat, street: state.street };
}

/**
 * Panning at the same zoom never changes the heat/street sheet.
 * Zoom-in / zoom-out past the coverage threshold still retier.
 */
export function freezeHeatSheetOnPan(
  prevView: MapRegionView | null | undefined,
  nextView: MapRegionView,
  prevSheet: { heat: HeatCellLayer; street: boolean } | null | undefined,
): { heat: HeatCellLayer; street: boolean } {
  if (prevView && prevSheet && sameMapZoom(prevView, nextView)) return prevSheet;
  return liveHeatSheet(nextView);
}
