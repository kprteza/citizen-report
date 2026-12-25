import { HEAT_BORDER_COLOR } from "./heatFillStyle";

/** Shared administrative border paint for MapLibre + Leaflet. */
export const ADMIN_BORDER_COLOR = HEAT_BORDER_COLOR;

/**
 * Municipal dashes — dark charcoal so they read on zero-count green and the
 * AQI ramp without competing with the lighter solid region/prefecture strokes.
 */
export const ADMIN_BORDER_MUNICIPALITY_COLOR = "rgba(15, 23, 42, 0.58)";

/** Regional (macro) — thickest solid line. */
export const ADMIN_BORDER_MACRO_WIDTH = 1.9;
/** Prefectural — thinner solid line. */
export const ADMIN_BORDER_PREFECTURE_WIDTH = 1.05;
/** Municipal — dashed, slightly thinner than prefecture. */
export const ADMIN_BORDER_MUNICIPALITY_WIDTH = 0.85;
/**
 * MapLibre `line-dasharray` is multiples of line-width.
 * `[3.5, 4.5]` at 0.85px ≈ 3px dash / 3.8px gap — readable on retina.
 */
export const ADMIN_BORDER_MUNICIPALITY_DASHARRAY: [number, number] = [3.5, 4.5];
/** Leaflet dashArray is CSS pixels, so a wider pair matches the MapLibre look. */
export const ADMIN_BORDER_MUNICIPALITY_LEAFLET_DASH = "8, 10";

export type AdminBorderKind = "macro" | "prefecture" | "municipality";

export function adminBorderKind(
  layer: string | undefined,
  fallback: AdminBorderKind = "municipality",
): AdminBorderKind {
  if (layer === "macro" || layer === "prefecture" || layer === "municipality") return layer;
  return fallback;
}

/**
 * Admin borders follow the heat sheet 1:1 (numeric opacity, 240ms fade):
 *   region        → region stroke only
 *   prefecture    → region + prefecture strokes
 *   municipality  → region + prefecture + municipal dashes
 *   street / pins → none
 */
export function adminMacroLineOpacity(
  heat: AdminBorderKind | "pins",
  street = false,
): number {
  if (street || heat === "pins") return 0;
  return 1;
}

export function adminPrefectureLineOpacity(
  heat: AdminBorderKind | "pins",
  street = false,
): number {
  if (street || heat === "macro" || heat === "pins") return 0;
  return 1;
}

export function adminMunicipalityLineOpacity(
  heat: AdminBorderKind | "pins",
  street = false,
): number {
  if (street || heat !== "municipality") return 0;
  return 1;
}
