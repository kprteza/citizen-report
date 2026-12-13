/**
 * How far the user may zoom out past the view that fits Japan on this screen.
 * Two steps is the product limit: Japan stays the subject, the ocean does not.
 */
export const ZOOM_OUT_STEPS_PAST_JAPAN = 2;

/** Degrees of padding around the national land box. Panning stops here. */
export const JAPAN_PAN_MARGIN_DEG = 1.5;

export const JAPAN_LAND_BOX = {
  minLat: 24.0,
  maxLat: 46.2,
  minLng: 122.0,
  maxLng: 154.5,
} as const;

/** Main islands used for the opening camera. Okinawa is south of this box. */
export const JAPAN_FIT_BOX = {
  minLat: 30.05,
  maxLat: 45.65,
  minLng: 129.15,
  maxLng: 145.95,
} as const;

/** Dark sea drawn over every country that is not Japan. */
export const OUTSIDE_JAPAN_COLOR = "#0b1220";

/** Leaflet maxBounds: [[south, west], [north, east]]. */
export function japanMaxBounds(): [[number, number], [number, number]] {
  return [
    [JAPAN_LAND_BOX.minLat - JAPAN_PAN_MARGIN_DEG, JAPAN_LAND_BOX.minLng - JAPAN_PAN_MARGIN_DEG],
    [JAPAN_LAND_BOX.maxLat + JAPAN_PAN_MARGIN_DEG, JAPAN_LAND_BOX.maxLng + JAPAN_PAN_MARGIN_DEG],
  ];
}

/**
 * Lowest zoom for this screen.
 * `fitZoom` is the zoom Leaflet picks so {@link JAPAN_FIT_BOX} fills the map.
 * `boundsCoverZoom`, when passed, is a floor. The map does not pass it: on a
 * tall phone that floor is higher than the Japan fit and crops the country.
 * Zooming out two steps shows more ocean. The land mask hides other countries.
 */
export function minZoomBelowJapanFit(fitZoom: number, boundsCoverZoom?: number): number {
  const stepped = Number.isFinite(fitZoom) ? Math.max(1, fitZoom - ZOOM_OUT_STEPS_PAST_JAPAN) : 2;
  if (boundsCoverZoom == null || !Number.isFinite(boundsCoverZoom)) return stepped;
  return Math.max(stepped, boundsCoverZoom);
}
