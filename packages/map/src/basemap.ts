/**
 * Street tiles load only in the pin/dot tier. National, region, prefecture,
 * and municipality frames stay dark sea plus Japan heat polygons — no raster
 * wait and no tile seams on first paint.
 *
 * CARTO Positron (`light_all`) now returns an "API KEY REQUIRED" watermark.
 * ESRI Light Gray is the same idea that still serves: pale streets, water,
 * and place names — no contour lines and no temple/school/post-office icons.
 */
export const STREET_TILE_URL =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}";
export const STREET_LABEL_TILE_URL =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}";
export const STREET_TILE_ATTRIBUTION =
  "Tiles © Esri — Esri, TomTom, Garmin, FAO, NOAA, USGS";
export const STREET_TILE_MAX_NATIVE_ZOOM = 16;
export const STREET_TILE_MAX_ZOOM = 18;
export const STREET_TILE_KEEP_BUFFER = 4;
/** Load tiles during pan (async) so keepBuffer gaps fill without waiting for gesture end. */
export const STREET_TILE_UPDATE_WHEN_IDLE = false;

/** Individual dots when the pin tier first opens. */
export const PIN_DOT_RADIUS = 5.5;
/** Deep street zoom (~z18). */
export const PIN_DOT_RADIUS_MAX = 8.5;
export const PIN_DOT_ZOOM_IN = 13;
export const PIN_DOT_SELECTED_EXTRA = 1;
/** Selected radius at pin-tier entry; prefer {@link selectedPinDotRadius} while zooming. */
export const PIN_DOT_SELECTED_RADIUS = PIN_DOT_RADIUS + PIN_DOT_SELECTED_EXTRA;
/** Converged dots stay in the same language, only slightly larger. */
export const PIN_CLUSTER_RADIUS_MIN = 6.5;
export const PIN_CLUSTER_RADIUS_MAX = 9.5;
/** Translucent so street labels stay readable underneath. */
export const PIN_DOT_FILL_OPACITY = 0.72;
/** Invisible hit radius in CSS pixels (~28px across). */
export const PIN_DOT_HIT_RADIUS = 14;
export const USER_DOT_RADIUS = 5;

export function streetTilesEnabled(
  layer: "macro" | "prefecture" | "municipality" | "pins",
): boolean {
  return layer === "pins";
}

/** Leaflet zoom from a longitude span (uncapped — pin radius needs z17–18). */
export function leafletZoomFromView(longitudeDelta: number): number {
  return Math.log2(360 / Math.max(longitudeDelta, 0.0008));
}

export function pinDotRadiusForZoom(zoom: number): number {
  const span = Math.max(1, STREET_TILE_MAX_ZOOM - PIN_DOT_ZOOM_IN);
  const t = Math.min(1, Math.max(0, (zoom - PIN_DOT_ZOOM_IN) / span));
  return PIN_DOT_RADIUS + t * (PIN_DOT_RADIUS_MAX - PIN_DOT_RADIUS);
}

export function selectedPinDotRadius(zoom: number): number {
  return pinDotRadiusForZoom(zoom) + PIN_DOT_SELECTED_EXTRA;
}

export function clusterDotRadius(count: number, zoom = PIN_DOT_ZOOM_IN): number {
  const base = pinDotRadiusForZoom(zoom);
  const bump = count <= 6 ? 1 : 1.5;
  return Math.min(PIN_CLUSTER_RADIUS_MAX, Math.max(PIN_CLUSTER_RADIUS_MIN, base + bump));
}
