/**
 * Street tiles are only attached at pin zoom. National, region, prefecture,
 * and municipality frames are dark sea plus Japan heat polygons, so the map
 * never waits on a tile server and has no raster seams.
 *
 * Esri's dark gray canvas is already dark and small. World_Street_Map was a
 * labelled street sheet that had to be inverted, and each tile was ~20 KB at
 * the national zoom.
 */
export const STREET_TILE_URL =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}";
export const STREET_TILE_ATTRIBUTION = "Tiles © Esri";

/** Street tiles stay off until individual pins. */
export function streetTilesEnabled(
  layer: "macro" | "prefecture" | "municipality" | "pins",
): boolean {
  return layer === "pins";
}
