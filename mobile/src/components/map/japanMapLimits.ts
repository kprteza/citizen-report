import type { MapRegionView } from "./types";
import { JAPAN_FIT_BOX } from "../../../../packages/map/src/lock";
import { macroFillRings } from "../../regions/boundaries/prefectureDisplay";
import { MACRO_REGIONS } from "../../regions/macroRegions";

/** Geographic extent of Japan (main islands + Okinawa). */
export const JAPAN_GEO_BOUNDS = {
  minLat: 24.0,
  maxLat: 46.2,
  minLng: 122.0,
  maxLng: 154.5,
} as const;

const LAND_LAT_SPAN = JAPAN_GEO_BOUNDS.maxLat - JAPAN_GEO_BOUNDS.minLat;
const LAND_LNG_SPAN = JAPAN_GEO_BOUNDS.maxLng - JAPAN_GEO_BOUNDS.minLng;

/** Margin on each side of the landmass bbox (tighter than early builds — closer to NERV 全国 framing). */
export const JAPAN_VIEW_PADDING = 1.06;

export const JAPAN_NATIONAL_CENTER = {
  latitude: (JAPAN_FIT_BOX.minLat + JAPAN_FIT_BOX.maxLat) / 2,
  longitude: (JAPAN_FIT_BOX.minLng + JAPAN_FIT_BOX.maxLng) / 2,
};

/** Furthest the user can zoom out — Japan landmass plus 10% border on every side. */
export const JAPAN_MAX_ZOOM_OUT = {
  latitudeDelta: LAND_LAT_SPAN * JAPAN_VIEW_PADDING,
  longitudeDelta: LAND_LNG_SPAN * JAPAN_VIEW_PADDING,
};

/**
 * Opening frame: Hokkaido through Okinawa, with a little padding.
 */
export const JAPAN_MAIN_ISLANDS = {
  minLat: JAPAN_FIT_BOX.minLat,
  maxLat: JAPAN_FIT_BOX.maxLat,
  minLng: JAPAN_FIT_BOX.minLng,
  maxLng: JAPAN_FIT_BOX.maxLng,
} as const;

const MAIN_LAT_SPAN = JAPAN_MAIN_ISLANDS.maxLat - JAPAN_MAIN_ISLANDS.minLat;
const MAIN_LNG_SPAN = JAPAN_MAIN_ISLANDS.maxLng - JAPAN_MAIN_ISLANDS.minLng;

/** Default national dashboard map view. */
export const JAPAN_NATIONAL_VIEW: MapRegionView = {
  latitude: (JAPAN_MAIN_ISLANDS.minLat + JAPAN_MAIN_ISLANDS.maxLat) / 2,
  longitude: (JAPAN_MAIN_ISLANDS.minLng + JAPAN_MAIN_ISLANDS.maxLng) / 2,
  latitudeDelta: MAIN_LAT_SPAN * 1.08,
  longitudeDelta: MAIN_LNG_SPAN * 1.08,
};

export const OUTSIDE_MASK_COLOR = "#0b1220";
export const OUTSIDE_MASK_FILL_OPACITY = 1;

export interface MapCoordinate {
  latitude: number;
  longitude: number;
}

function nearlyEqual(a: number, b: number, eps = 0.001): boolean {
  return Math.abs(a - b) < eps;
}

/** Keep Japan in view and cap zoom-out; no continuous pan nudging. */
export function clampMapRegion(view: MapRegionView): MapRegionView {
  // The map min zoom already stops a real zoom-out at the fitted Japan frame.
  // Shrinking the reported span here made a tall phone look more zoomed-in
  // than the camera, so the heat tier used the wrong coverage.
  const latitudeDelta = view.latitudeDelta;
  const longitudeDelta = view.longitudeDelta;

  const halfLat = latitudeDelta / 2;
  const halfLng = longitudeDelta / 2;

  let latitude = view.latitude;
  let longitude = view.longitude;

  // A phone at minimum zoom sees more map than the landmass. Pulling the
  // center back to the national point fights the finger and shakes the map.
  if (halfLat * 2 < LAND_LAT_SPAN) {
    const minLat = JAPAN_GEO_BOUNDS.minLat - halfLat;
    const maxLat = JAPAN_GEO_BOUNDS.maxLat + halfLat;
    latitude = Math.min(maxLat, Math.max(minLat, latitude));
  }

  if (halfLng * 2 < LAND_LNG_SPAN) {
    const minLng = JAPAN_GEO_BOUNDS.minLng - halfLng;
    const maxLng = JAPAN_GEO_BOUNDS.maxLng + halfLng;
    longitude = Math.min(maxLng, Math.max(minLng, longitude));
  }

  return { latitude, longitude, latitudeDelta, longitudeDelta };
}

/**
 * Always false. Minimum zoom already stops a real zoom-out. Flying the camera
 * back when a tall or wide screen shows more than the Japan frame shakes the map:
 * one correction overflows the other axis, and the view bounces.
 */
export function mapRegionNeedsSnap(_raw: MapRegionView, _clamped: MapRegionView): boolean {
  return false;
}

export function mapRegionsEqual(a: MapRegionView, b: MapRegionView): boolean {
  return (
    nearlyEqual(a.latitude, b.latitude) &&
    nearlyEqual(a.longitude, b.longitude) &&
    nearlyEqual(a.latitudeDelta, b.latitudeDelta) &&
    nearlyEqual(a.longitudeDelta, b.longitudeDelta)
  );
}

function boxRing(
  minLat: number,
  minLng: number,
  maxLat: number,
  maxLng: number,
): MapCoordinate[] {
  return [
    { latitude: minLat, longitude: minLng },
    { latitude: minLat, longitude: maxLng },
    { latitude: maxLat, longitude: maxLng },
    { latitude: maxLat, longitude: minLng },
  ];
}

function japanPaddedFrameBounds() {
  const padLat = (LAND_LAT_SPAN * (JAPAN_VIEW_PADDING - 1)) / 2;
  const padLng = (LAND_LNG_SPAN * (JAPAN_VIEW_PADDING - 1)) / 2;
  return {
    minLat: JAPAN_GEO_BOUNDS.minLat - padLat,
    maxLat: JAPAN_GEO_BOUNDS.maxLat + padLat,
    minLng: JAPAN_GEO_BOUNDS.minLng - padLng,
    maxLng: JAPAN_GEO_BOUNDS.maxLng + padLng,
  };
}

/** Grey overlays outside the Japan landmass frame (4 non-overlapping strips). */
export function outsideJapanMaskRings(): MapCoordinate[][] {
  const { minLat, maxLat, minLng, maxLng } = japanPaddedFrameBounds();
  const worldLat = 85;
  const worldLng = 180;
  return [
    boxRing(maxLat, -worldLng, worldLat, worldLng),
    boxRing(-worldLat, -worldLng, minLat, worldLng),
    boxRing(minLat, -worldLng, maxLat, minLng),
    boxRing(minLat, maxLng, maxLat, worldLng),
  ];
}

/**
 * Leaflet must not use the strip mask: ±180° quads wrap and paint horizontal bands over Japan.
 * One exterior world ring plus a rectangular hole matches native Google Maps masking.
 */
export function outsideJapanMaskLeafletRings(): MapCoordinate[][] {
  const { minLat, maxLat, minLng, maxLng } = japanPaddedFrameBounds();
  const outer = boxRing(-85, -180, 85, 180);
  const hole = boxRing(minLat, minLng, maxLat, maxLng).reverse();
  return [outer, hole];
}

/**
 * World fill with a hole for every Japanese coastline, including Okinawa.
 * Other countries' tiles stay covered. Japan's land stays open so streets show.
 */
export function japanLandMaskLeafletRings(): MapCoordinate[][] {
  const outer = boxRing(-85, -180, 85, 180);
  const holes: MapCoordinate[][] = [];
  for (const region of MACRO_REGIONS) {
    for (const ring of macroFillRings(region.code)) {
      if (ring.length >= 3) holes.push([...ring].reverse());
    }
  }
  return [outer, ...holes];
}

/** Leaflet / Google Maps min zoom for the national Japan frame. */
export function japanMinZoomLevel(): number {
  return japanNativeMinZoomLevel();
}

/** Prevents zooming out past the Japan national frame (Google Maps provider). */
export function japanNativeMinZoomLevel(): number {
  const delta = JAPAN_MAX_ZOOM_OUT.longitudeDelta;
  return Math.max(4, Math.ceil(Math.log2(360 / delta)));
}

export function isValidMapRegion(view: MapRegionView): boolean {
  return (
    Number.isFinite(view.latitude) &&
    Number.isFinite(view.longitude) &&
    Number.isFinite(view.latitudeDelta) &&
    Number.isFinite(view.longitudeDelta) &&
    view.latitudeDelta > 0 &&
    view.longitudeDelta > 0 &&
    Math.abs(view.latitude) <= 90 &&
    Math.abs(view.longitude) <= 180
  );
}

export function sanitizeMapRegion(view: MapRegionView): MapRegionView {
  if (!isValidMapRegion(view)) return { ...JAPAN_NATIONAL_VIEW };
  return clampMapRegion(view);
}

export function isCoordinateInJapan(point: { latitude: number; longitude: number }): boolean {
  return (
    point.latitude >= JAPAN_GEO_BOUNDS.minLat &&
    point.latitude <= JAPAN_GEO_BOUNDS.maxLat &&
    point.longitude >= JAPAN_GEO_BOUNDS.minLng &&
    point.longitude <= JAPAN_GEO_BOUNDS.maxLng
  );
}

/** City-scale GPS frame — municipality zoom, not prefecture. */
export const USER_LOCATION_DELTA = 0.08;

/** City-scale frame centered on the device, clamped to the Japan map. */
export function viewForUserLocation(point: { latitude: number; longitude: number }): MapRegionView {
  return sanitizeMapRegion({
    latitude: point.latitude,
    longitude: point.longitude,
    latitudeDelta: USER_LOCATION_DELTA,
    longitudeDelta: USER_LOCATION_DELTA,
  });
}

export function regionExceedsJapanZoomLimit(view: MapRegionView): boolean {
  return (
    view.latitudeDelta > JAPAN_MAX_ZOOM_OUT.latitudeDelta + 0.02 ||
    view.longitudeDelta > JAPAN_MAX_ZOOM_OUT.longitudeDelta + 0.02
  );
}
