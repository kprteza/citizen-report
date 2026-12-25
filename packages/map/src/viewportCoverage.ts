import type { MapRegionView } from "./mapView";
import {
  getMunicipalityBoundary,
  getPrefectureBoundary,
  municipalityCodesInView,
  municipalityPrefectureLoaded,
  prefectureBbox,
  prefectureBoundariesLoaded,
  prefectureCodeForPoint,
  prefectureCodesInView,
} from "./regions/boundaries";
import { macroFillRings } from "./regions/boundaries/prefectureDisplay";
import { JAPAN_PREFECTURES } from "./regions/catalog";
import { MACRO_REGIONS } from "./regions/macroRegions";
import type { BoundaryBbox, CompactRing } from "./regions/boundaries/types";

function viewportAreaSqKm(view: MapRegionView): number {
  const latKm = view.latitudeDelta * 111.32;
  const lngKm = view.longitudeDelta * 111.32 * Math.cos((view.latitude * Math.PI) / 180);
  return Math.abs(latKm * lngKm);
}

/**
 * Enter a finer tier when one area covers this much of the screen.
 * Regions still use the larger of filled land and the on-screen ring box
 * (Kanto filling the phone, Tohoku spanning top-to-bottom). Prefecture →
 * municipality uses **clipped land only**, so a diagonal AABB like Ibaraki
 * cannot open municipalities while most of the pixels are still sea.
 */
export const COVERAGE_ENTER = 0.5;
/**
 * Same 50% line as {@link COVERAGE_ENTER}. Zoom-in and zoom-out switch at
 * this coverage so fast and slow pinches to one camera land on one tier.
 */
export const COVERAGE_EXIT = COVERAGE_ENTER;
/**
 * Unique-mainland municipality only when that mainland actually fills the
 * camera. Tokyo's mainland is ~0.4°×1.0°, so on a portrait phone it "fits"
 * while Saitama / Kanagawa / Chiba still dominate the screen.
 */
export const SOLO_MAINLAND_DOMINANCE = 0.35;
/** View may be this much larger than the focused mainland and still count as inside it (Ōme). */
export const SOLO_VIEW_SLACK = 1.2;

/**
 * Polygon coverage when `known`, plus a bbox upper bound used while rings
 * are still loading. Missing rings must not be treated as 0% coverage.
 */
export interface CoverageSample {
  value: number;
  known: boolean;
  upperBound: number;
}

interface XY {
  x: number;
  y: number;
}

function project(latitude: number, longitude: number, lat0: number): XY {
  return {
    x: longitude * 111.32 * Math.cos((lat0 * Math.PI) / 180),
    y: latitude * 111.32,
  };
}

function shoelace(points: XY[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const next = points[(i + 1) % points.length]!;
    const cur = points[i]!;
    area += cur.x * next.y - next.x * cur.y;
  }
  return Math.abs(area) / 2;
}

function clip(poly: XY[], inside: (p: XY) => boolean, cross: (a: XY, b: XY) => XY): XY[] {
  if (poly.length === 0) return [];
  const out: XY[] = [];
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

function clipToRect(poly: XY[], west: number, east: number, south: number, north: number): XY[] {
  const lerp = (a: XY, b: XY, t: number): XY => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  });
  let next = clip(
    poly,
    (p) => p.x >= west,
    (a, b) => lerp(a, b, (west - a.x) / (b.x - a.x || 1e-9)),
  );
  next = clip(
    next,
    (p) => p.x <= east,
    (a, b) => lerp(a, b, (east - a.x) / (b.x - a.x || 1e-9)),
  );
  next = clip(
    next,
    (p) => p.y >= south,
    (a, b) => lerp(a, b, (south - a.y) / (b.y - a.y || 1e-9)),
  );
  next = clip(
    next,
    (p) => p.y <= north,
    (a, b) => lerp(a, b, (north - a.y) / (b.y - a.y || 1e-9)),
  );
  return next;
}

function viewEdges(view: MapRegionView) {
  return {
    south: view.latitude - view.latitudeDelta / 2,
    north: view.latitude + view.latitudeDelta / 2,
    west: view.longitude - view.longitudeDelta / 2,
    east: view.longitude + view.longitudeDelta / 2,
  };
}

/** True when `bbox` lies entirely inside the camera (tiny epsilon for float edges). */
export function bboxFullyInside(bbox: BoundaryBbox, view: MapRegionView, epsilon = 1e-7): boolean {
  const { south, north, west, east } = viewEdges(view);
  const [minLat, minLng, maxLat, maxLng] = bbox;
  return (
    minLat >= south - epsilon &&
    maxLat <= north + epsilon &&
    minLng >= west - epsilon &&
    maxLng <= east + epsilon
  );
}

function ringShoelace(ring: CompactRing): number {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const [lat1, lng1] = ring[i]!;
    const [lat2, lng2] = ring[(i + 1) % ring.length]!;
    area += lng1 * lat2 - lng2 * lat1;
  }
  return Math.abs(area) / 2;
}

const MAIN_LANDMASS_BBOX = new Map<string, BoundaryBbox>();

/**
 * Axis-aligned box of a prefecture's **largest polygon ring** — Honshu Tokyo, not
 * Ogasawara; Kyushu Kagoshima, not Amami. Distant island chains must not keep
 * the mainland from counting as "fully inside the viewport".
 */
export function prefectureMainLandmassBbox(code: string): BoundaryBbox | undefined {
  const cached = MAIN_LANDMASS_BBOX.get(code);
  if (cached) return cached;
  const shape = getPrefectureBoundary(code);
  if (!shape || shape.rings.length === 0) return undefined;
  let best = shape.rings[0]!;
  let bestArea = -1;
  for (const ring of shape.rings) {
    const area = ringShoelace(ring);
    if (area > bestArea) {
      bestArea = area;
      best = ring;
    }
  }
  const box = bboxOfRings([best]);
  MAIN_LANDMASS_BBOX.set(code, box);
  return box;
}

/**
 * True when this camera should paint municipalities instead of prefecture fills:
 * one prefecture covers ≥50% of the screen, **or** exactly one mainland bbox
 * fills the camera, **or** the camera is inside one prefecture's mainland
 * (zoom-in past the unique-fit window — otherwise Tokyo would pop back to
 * prefecture fills). A postage-stamp unique fit (Tokyo inside a Kanto view)
 * is **not** municipality.
 */
function viewInsideMainland(box: BoundaryBbox, view: MapRegionView, slack = SOLO_VIEW_SLACK): boolean {
  return (
    view.latitudeDelta + 1e-7 < (box[2] - box[0]) * slack &&
    view.longitudeDelta + 1e-7 < (box[3] - box[1]) * slack
  );
}

export function sampleSoloPrefecture(view: MapRegionView): CoverageSample {
  if (!prefectureBoundariesLoaded()) {
    return { value: 0, known: false, upperBound: 1 };
  }
  const full: string[] = [];
  for (const pref of JAPAN_PREFECTURES) {
    const box = prefectureMainLandmassBbox(pref.code);
    if (box && bboxFullyInside(box, view)) full.push(pref.code);
  }
  if (full.length >= 2) {
    return { value: 0, known: true, upperBound: 0 };
  }
  const focus = prefectureCodeForPoint({
    latitude: view.latitude,
    longitude: view.longitude,
  });
  if (!focus) {
    return { value: 0, known: true, upperBound: 0 };
  }
  const box = prefectureMainLandmassBbox(focus);
  if (!box) {
    return { value: 0, known: true, upperBound: 1 };
  }
  if (viewInsideMainland(box, view) || bboxFraction(box, view) >= SOLO_MAINLAND_DOMINANCE) {
    return { value: 1, known: true, upperBound: 1 };
  }
  return { value: 0, known: true, upperBound: 1 };
}

function bboxFraction(bbox: BoundaryBbox, view: MapRegionView): number {
  const viewArea = viewportAreaSqKm(view);
  if (viewArea <= 0) return 0;
  const south = view.latitude - view.latitudeDelta / 2;
  const north = view.latitude + view.latitudeDelta / 2;
  const west = view.longitude - view.longitudeDelta / 2;
  const east = view.longitude + view.longitudeDelta / 2;
  const [minLat, minLng, maxLat, maxLng] = bbox;
  const latSpan = Math.max(0, Math.min(north, maxLat) - Math.max(south, minLat));
  const lngSpan = Math.max(0, Math.min(east, maxLng) - Math.max(west, minLng));
  const mid = (Math.max(south, minLat) + Math.min(north, maxLat)) / 2;
  const overlap = latSpan * 111.32 * lngSpan * 111.32 * Math.cos((mid * Math.PI) / 180);
  return overlap / viewArea;
}

interface VisibleFootprint {
  /** Filled polygon area / viewport area (sea between coasts is not land). */
  land: number;
  /** Axis-aligned box of rings clipped to the view / viewport (includes bays). */
  bboxArea: number;
}

function emptyFootprint(): VisibleFootprint {
  return { land: 0, bboxArea: 0 };
}

function footprintValue(footprint: VisibleFootprint): number {
  return Math.max(footprint.land, footprint.bboxArea);
}

/** Clipped land fraction only — ignores the inflated AABB of a diagonal prefecture. */
export function prefectureLandAndBox(view: MapRegionView): { land: number; box: number } {
  const sample = samplePrefectureFootprint(view);
  return { land: sample.land, box: sample.bboxArea };
}

function samplePrefectureFootprint(view: MapRegionView): VisibleFootprint {
  const codes = prefectureCodesInView(view);
  let best = emptyFootprint();
  let bestScore = 0;
  for (const code of codes) {
    const shape = getPrefectureBoundary(code);
    if (!shape) continue;
    const fp = visibleFootprint(shape.rings, view);
    const score = Math.max(fp.land, fp.bboxArea);
    if (score > bestScore) {
      best = fp;
      bestScore = score;
    }
  }
  return best;
}

function visibleFootprint(rings: CompactRing[], view: MapRegionView): VisibleFootprint {
  const viewArea = viewportAreaSqKm(view);
  if (viewArea <= 0 || rings.length === 0) return emptyFootprint();
  const lat0 = view.latitude;
  const north = project(view.latitude + view.latitudeDelta / 2, view.longitude, lat0).y;
  const south = project(view.latitude - view.latitudeDelta / 2, view.longitude, lat0).y;
  const east = project(view.latitude, view.longitude + view.longitudeDelta / 2, lat0).x;
  const west = project(view.latitude, view.longitude - view.longitudeDelta / 2, lat0).x;
  const rectW = east - west;
  const rectH = north - south;
  if (rectW <= 0 || rectH <= 0) return emptyFootprint();

  let land = 0;
  let bboxArea = 0;
  for (const ring of rings) {
    const projected = ring.map(([latitude, longitude]) => project(latitude, longitude, lat0));
    const clipped = clipToRect(projected, west, east, south, north);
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
    // One ring at a time so Tokyo's Ogasawara chain cannot stretch Kanto's
    // box across half the national map.
    const latFrac = Math.min(1, (maxY - minY) / rectH);
    const lngFrac = Math.min(1, (maxX - minX) / rectW);
    const ringBox = latFrac * lngFrac;
    if (ringBox > bboxArea) bboxArea = ringBox;
  }
  return { land, bboxArea };
}

function shapeCoverage(rings: CompactRing[], bbox: BoundaryBbox, view: MapRegionView): number {
  if (bboxFraction(bbox, view) <= 0) return 0;
  return footprintValue(visibleFootprint(rings, view));
}

function landCoverage(rings: CompactRing[], bbox: BoundaryBbox, view: MapRegionView): number {
  if (bboxFraction(bbox, view) <= 0) return 0;
  return visibleFootprint(rings, view).land;
}

function bboxOfRings(rings: CompactRing[]): BoundaryBbox {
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

const REGION_SHAPES: { code: string; rings: CompactRing[]; bbox: BoundaryBbox }[] =
  MACRO_REGIONS.map((region) => {
    const rings = macroFillRings(region.code).map((ring) =>
      ring.map((point) => [point.latitude, point.longitude] as [number, number]),
    );
    return { code: region.code, rings, bbox: bboxOfRings(rings) };
  });

/** Largest share of the viewport covered by one dissolved region (Kanto, Kansai, …). */
export function maxRegionCoverage(view: MapRegionView): number {
  return sampleRegionCoverage(view).value;
}

export function sampleRegionCoverage(view: MapRegionView): CoverageSample {
  let max = 0;
  for (const region of REGION_SHAPES) {
    if (!region.rings.length) continue;
    const covered = shapeCoverage(region.rings, region.bbox, view);
    if (covered > max) max = covered;
  }
  return { value: max, known: true, upperBound: max };
}

/** Largest share of the viewport covered by one prefecture. */
export function maxPrefectureCoverage(view: MapRegionView): number {
  return samplePrefectureCoverage(view).value;
}

export function samplePrefectureCoverage(view: MapRegionView): CoverageSample {
  const codes = prefectureCodesInView(view);
  const known = prefectureBoundariesLoaded();
  let value = 0;
  let upperBound = 0;
  for (const code of codes) {
    const shape = getPrefectureBoundary(code);
    const bbox = shape?.bbox ?? prefectureBbox(code);
    if (!bbox) continue;
    const bound = bboxFraction(bbox, view);
    if (bound > upperBound) upperBound = bound;
    if (!shape) continue;
    const covered = landCoverage(shape.rings, shape.bbox, view);
    if (covered > value) value = covered;
  }
  return { value, known, upperBound };
}

/** Prefectures whose bbox could hide a municipality covering 50% of the view. */
export function municipalityPrefecturesNeeded(view: MapRegionView): string[] {
  const solo = sampleSoloPrefecture(view);
  if (solo.known && solo.value >= 1) {
    return prefectureCodesInView(view);
  }
  return prefectureCodesInView(view).filter((code) => {
    const bbox = prefectureBbox(code);
    return bbox != null && bboxFraction(bbox, view) >= COVERAGE_EXIT;
  });
}

/** Largest share of the viewport covered by one municipality. */
export function maxMunicipalityCoverage(view: MapRegionView): number {
  return sampleMunicipalityCoverage(view).value;
}

export function sampleMunicipalityCoverage(view: MapRegionView): CoverageSample {
  const needed = municipalityPrefecturesNeeded(view);
  if (needed.length === 0) {
    return { value: 0, known: true, upperBound: 0 };
  }
  let max = 0;
  for (const code of municipalityCodesInView(view)) {
    const shape = getMunicipalityBoundary(code);
    if (!shape) continue;
    if (bboxFraction(shape.bbox, view) < COVERAGE_EXIT) continue;
    const covered = shapeCoverage(shape.rings, shape.bbox, view);
    if (covered > max) max = covered;
  }
  if (max >= COVERAGE_ENTER) {
    return { value: max, known: true, upperBound: max };
  }
  const known = needed.every((code) => municipalityPrefectureLoaded(code));
  if (!known) {
    return { value: max, known: false, upperBound: 1 };
  }
  return { value: max, known: true, upperBound: max };
}
