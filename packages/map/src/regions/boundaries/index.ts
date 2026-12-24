import type { MapRegionView } from "../../mapView";
import type { BoundaryBbox, BoundaryShape, CompactRing, MapCoordinate } from "./types";
import { JAPAN_PREFECTURES } from "../catalog";
import { getMacroRegion, MACRO_REGIONS } from "../macroRegions";
import { shapeToCoordinates, toMapRing } from "./types";
import municipalitiesByPrefectureData from "./municipalities-by-prefecture.generated.json";
import prefectureBboxesData from "./prefectureBboxes.generated.json";
import { getLoadedMunicipalityBoundary, municipalityPrefectureLoaded } from "./municipalityLoad";
import {
  getLoadedPrefectureBoundary,
  getLoadedPrefectures,
  prefectureBoundariesLoaded,
} from "./prefectureLoad";

export {
  loadAllMunicipalityBoundaries,
  loadMunicipalitiesForPrefectures,
  municipalityPrefectureLoaded,
  subscribeMunicipalityBoundaries,
} from "./municipalityLoad";
export {
  loadPrefectureBoundaries,
  prefectureBoundariesLoaded,
  subscribePrefectureBoundaries,
} from "./prefectureLoad";
export { loadJapanTopology, japanTopologyLoaded } from "./topology";

const municipalitiesByPrefecture = municipalitiesByPrefectureData as unknown as Record<
  string,
  string[]
>;
const PREFECTURE_BBOXES = prefectureBboxesData as unknown as Record<string, BoundaryBbox>;

const municipalityToPrefecture: Record<string, string> = {};
for (const [pref, codes] of Object.entries(municipalitiesByPrefecture)) {
  for (const code of codes) municipalityToPrefecture[code] = pref;
}

export function prefectureCodeForMunicipality(lgCode: string): string | undefined {
  return municipalityToPrefecture[lgCode];
}

const prefCodesInViewCache = new Map<string, string[]>();
const muniCodesInViewCache = new Map<string, string[]>();

export function getPrefectureBoundary(code: string): BoundaryShape | undefined {
  return getLoadedPrefectureBoundary(code);
}

export function getMunicipalityBoundary(lgCode: string): BoundaryShape | undefined {
  return getLoadedMunicipalityBoundary(lgCode);
}

/** One polygon part of a macro region (prefecture outline, shared fill color at render). */
export interface MacroBoundaryPart extends BoundaryShape {
  partId: string;
}

/** Prefecture polygons that make up a macro region (地方). */
export function getMacroBoundary(macroCode: string): MacroBoundaryPart[] {
  const macro = getMacroRegion(macroCode);
  if (!macro) return [];
  return macro.prefectureCodes.flatMap((code) => {
    const shape = getLoadedPrefectureBoundary(code);
    return shape ? [{ ...shape, partId: code }] : [];
  });
}

/** Label anchor for a macro-region count badge. */
export function macroLabelCoordinate(macroCode: string): MapCoordinate | undefined {
  const macro = getMacroRegion(macroCode);
  if (!macro) return undefined;
  let lat = 0;
  let lng = 0;
  let n = 0;
  for (const code of macro.prefectureCodes) {
    const pref = JAPAN_PREFECTURES.find((p) => p.code === code);
    if (!pref) continue;
    lat += pref.latitude;
    lng += pref.longitude;
    n += 1;
  }
  if (!n) return undefined;
  return { latitude: lat / n, longitude: lng / n };
}

export const MACRO_REGION_COUNT = MACRO_REGIONS.length;

export function boundaryRings(shape: BoundaryShape): MapCoordinate[][] {
  return shape.rings.map((ring: CompactRing) => toMapRing(ring));
}

export function boundaryLabel(shape: BoundaryShape): MapCoordinate {
  const [latitude, longitude] = shape.label;
  return { latitude, longitude };
}

function pointInCompactRing(latitude: number, longitude: number, ring: CompactRing): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [yi, xi] = ring[i]!;
    const [yj, xj] = ring[j]!;
    const intersect =
      yi > latitude !== yj > latitude && longitude < ((xj - xi) * (latitude - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** True when a coordinate lies inside a boundary polygon (outer ring minus holes). */
export function pointInBoundary(
  shape: BoundaryShape,
  latitude: number,
  longitude: number,
): boolean {
  const [minLat, minLng, maxLat, maxLng] = shape.bbox;
  if (latitude < minLat || latitude > maxLat || longitude < minLng || longitude > maxLng) {
    return false;
  }
  const [outer, ...holes] = shape.rings;
  if (!outer || !pointInCompactRing(latitude, longitude, outer)) return false;
  return !holes.some((hole) => pointInCompactRing(latitude, longitude, hole));
}

/** Prefecture whose polygon contains the point (accurate for heat binning). */
export function prefectureCodeForPoint(point: MapCoordinate): string | undefined {
  for (const pref of JAPAN_PREFECTURES) {
    const shape = getLoadedPrefectureBoundary(pref.code);
    if (shape && pointInBoundary(shape, point.latitude, point.longitude)) {
      return pref.code;
    }
  }
  return undefined;
}

/** Municipality lgCode whose polygon contains the point — same units as the region picker. */
export function municipalityCodeForPoint(point: MapCoordinate): string | undefined {
  const prefCode = prefectureCodeForPoint(point);
  const candidates = prefCode ? (municipalitiesByPrefecture[prefCode] ?? []) : [];

  for (const lgCode of candidates) {
    const shape = getLoadedMunicipalityBoundary(lgCode);
    if (shape && pointInBoundary(shape, point.latitude, point.longitude)) {
      return lgCode;
    }
  }
  return undefined;
}

function viewBbox(view: MapRegionView): BoundaryBbox {
  return [
    view.latitude - view.latitudeDelta / 2,
    view.longitude - view.longitudeDelta / 2,
    view.latitude + view.latitudeDelta / 2,
    view.longitude + view.longitudeDelta / 2,
  ];
}

function bboxIntersectsView(bbox: BoundaryBbox, view: MapRegionView): boolean {
  const [minLat, minLng, maxLat, maxLng] = viewBbox(view);
  const [bMinLat, bMinLng, bMaxLat, bMaxLng] = bbox;
  return bMaxLat >= minLat && bMinLat <= maxLat && bMaxLng >= minLng && bMinLng <= maxLng;
}

function viewCacheKey(view: MapRegionView): string {
  const round = (n: number) => n.toFixed(4);
  return [
    round(view.latitude),
    round(view.longitude),
    round(view.latitudeDelta),
    round(view.longitudeDelta),
  ].join(",");
}

/** Map region that frames a boundary with padding (for scope tabs / fit). */
export function mapViewForBoundary(shape: BoundaryShape, padding = 1.18): MapRegionView {
  const [minLat, minLng, maxLat, maxLng] = shape.bbox;
  const latitude = (minLat + maxLat) / 2;
  const longitude = (minLng + maxLng) / 2;
  const latSpan = Math.max((maxLat - minLat) * padding, 0.012);
  const lngSpan = Math.max((maxLng - minLng) * padding, 0.012);
  const cosLat = Math.cos((latitude * Math.PI) / 180);
  return {
    latitude,
    longitude,
    latitudeDelta: latSpan,
    longitudeDelta: Math.max(lngSpan, latSpan * Math.max(cosLat, 0.35)),
  };
}

export function mapViewForMunicipality(lgCode: string): MapRegionView | undefined {
  const shape = getMunicipalityBoundary(lgCode);
  return shape ? mapViewForBoundary(shape) : undefined;
}

/**
 * Target camera view when the user taps a heat polygon or count badge to drill down:
 * - macro -> prefecture view over its mainland prefectures
 * - prefecture -> municipality view centered on its mainland centroid
 * - municipality -> street/pin view centered on the municipality
 */
export function mapViewForHeatCell(cell: {
  id: string;
  layer: "macro" | "prefecture" | "municipality";
}): MapRegionView | undefined {
  if (cell.layer === "macro") {
    const macro = getMacroRegion(cell.id);
    if (!macro) return undefined;
    const coords = macro.prefectureCodes
      .map((code) => JAPAN_PREFECTURES.find((p) => p.code === code))
      .filter((p): p is (typeof JAPAN_PREFECTURES)[number] => Boolean(p));
    if (coords.length === 0) return undefined;
    const lats = coords.map((p) => p.latitude);
    const lngs = coords.map((p) => p.longitude);
    const latitude = (Math.min(...lats) + Math.max(...lats)) / 2;
    const longitude = (Math.min(...lngs) + Math.max(...lngs)) / 2;
    const latitudeDelta = Math.min(
      5.2,
      Math.max(2.4, (Math.max(...lats) - Math.min(...lats)) * 1.45 + 0.9),
    );
    const longitudeDelta = Math.min(
      5.2,
      Math.max(2.4, (Math.max(...lngs) - Math.min(...lngs)) * 1.45 + 0.9),
    );
    return { latitude, longitude, latitudeDelta, longitudeDelta };
  }

  if (cell.layer === "prefecture") {
    const shape = getPrefectureBoundary(cell.id);
    if (!shape) return undefined;
    const view = mapViewForBoundary(shape, 1.12);
    // Avoid remote island bboxes (Tokyo/Ogasawara, Okinawa, Kagoshima, Hokkaido) zooming out too far.
    if (view.latitudeDelta > 1.8 || view.longitudeDelta > 1.8) {
      const center = boundaryLabel(shape);
      return {
        latitude: center.latitude,
        longitude: center.longitude,
        latitudeDelta: 1.15,
        longitudeDelta: 1.15,
      };
    }
    return view;
  }

  const shape = getMunicipalityBoundary(cell.id);
  if (!shape) return undefined;
  const center = boundaryLabel(shape);
  const view = mapViewForBoundary(shape, 1.05);
  return {
    latitude: center.latitude,
    longitude: center.longitude,
    latitudeDelta: Math.min(view.latitudeDelta, 0.072),
    longitudeDelta: Math.min(view.longitudeDelta, 0.072),
  };
}

export function fitCoordinatesForMunicipality(lgCode: string): MapCoordinate[] | undefined {
  const shape = getMunicipalityBoundary(lgCode);
  return shape ? shapeToCoordinates(shape) : undefined;
}

export function prefectureBbox(code: string): BoundaryBbox | undefined {
  return getLoadedPrefectureBoundary(code)?.bbox ?? PREFECTURE_BBOXES[code];
}

export function prefectureCodesInView(view: MapRegionView): string[] {
  const key = `p:${viewCacheKey(view)}:${prefectureBoundariesLoaded() ? "1" : "0"}`;
  const cached = prefCodesInViewCache.get(key);
  if (cached) return cached;
  const prefectures = getLoadedPrefectures();
  const codes = prefectureBoundariesLoaded()
    ? Object.keys(prefectures).filter((code) => bboxIntersectsView(prefectures[code]!.bbox, view))
    : Object.keys(PREFECTURE_BBOXES).filter((code) =>
        bboxIntersectsView(PREFECTURE_BBOXES[code]!, view),
      );
  prefCodesInViewCache.set(key, codes);
  if (prefCodesInViewCache.size > 40) {
    const first = prefCodesInViewCache.keys().next().value;
    if (first) prefCodesInViewCache.delete(first);
  }
  return codes;
}

/** Municipality lgCodes whose boundary overlaps the current map viewport. */
export function municipalityCodesInView(view: MapRegionView): string[] {
  const prefs = prefectureCodesInView(view);
  const loadedMark = prefs.map((code) => (municipalityPrefectureLoaded(code) ? "1" : "0")).join("");
  const key = `m:${viewCacheKey(view)}:${loadedMark}`;
  const cached = muniCodesInViewCache.get(key);
  if (cached) return cached;
  const codes: string[] = [];
  for (const prefCode of prefs) {
    for (const lgCode of municipalitiesByPrefecture[prefCode] ?? []) {
      const boundary = getLoadedMunicipalityBoundary(lgCode);
      if (boundary && bboxIntersectsView(boundary.bbox, view)) codes.push(lgCode);
    }
  }
  muniCodesInViewCache.set(key, codes);
  if (muniCodesInViewCache.size > 40) {
    const first = muniCodesInViewCache.keys().next().value;
    if (first) muniCodesInViewCache.delete(first);
  }
  return codes;
}

export const PREFECTURE_BOUNDARY_COUNT = JAPAN_PREFECTURES.length;
export const MUNICIPALITY_BOUNDARY_COUNT = Object.values(municipalitiesByPrefecture).reduce(
  (n, codes) => n + codes.length,
  0,
);
