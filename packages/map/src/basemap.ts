/**
 * Street tiles are only attached at municipality / pin zoom. The national and
 * region frames are the local dark sea plus Japan heat polygons, so the first
 * paint does not wait on a tile server and never shows the "JAPAN" basemap label.
 *
 * Esri's dark gray canvas is already dark and small. World_Street_Map was a
 * labelled street sheet that had to be inverted, and each tile was ~20 KB at
 * the national zoom.
 */
export const STREET_TILE_URL =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}";
export const STREET_TILE_ATTRIBUTION = "Tiles © Esri";

/** Street tiles stay off at national / region zoom so first paint is local geometry. */
export function streetTilesEnabled(
  layer: "macro" | "prefecture" | "municipality" | "pins",
): boolean {
  return layer === "municipality" || layer === "pins";
}
