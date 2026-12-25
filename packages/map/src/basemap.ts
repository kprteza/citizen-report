/**
 * Street tiles load only in the pin/dot tier. National, region, prefecture,
 * and municipality frames stay dark sea plus Japan heat polygons — no raster
 * wait and no tile seams on first paint.
 *
 * GSI pale is the official Japan street sheet (roads, stations, neighborhoods)
 * and needs no API key. CARTO Voyager now watermarks without a key.
 */
export const STREET_TILE_URL =
  "https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png";
export const STREET_TILE_ATTRIBUTION =
  '<a href="https://maps.gsi.go.jp/development/ichiran.html">地理院タイル</a>';
export const STREET_TILE_MAX_ZOOM = 18;

/** Individual report dots: ~8px across, no stroke. */
export const PIN_DOT_RADIUS = 4;
export const PIN_DOT_SELECTED_RADIUS = 5;
/** Converged dots stay in the same language, only slightly larger. */
export const PIN_CLUSTER_RADIUS_MIN = 5;
export const PIN_CLUSTER_RADIUS_MAX = 6;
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

export function clusterDotRadius(count: number): number {
  return count <= 6 ? PIN_CLUSTER_RADIUS_MIN : PIN_CLUSTER_RADIUS_MAX;
}
