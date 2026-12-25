import { HEAT_BORDER_COLOR } from "./heatFillStyle";

/** Shared administrative border paint for MapLibre + Leaflet. */
export const ADMIN_BORDER_COLOR = HEAT_BORDER_COLOR;

/** Region stroke at national zoom — soft white, not a heavy grey ribbon. */
export const ADMIN_BORDER_MACRO_COLOR = "rgba(255, 255, 255, 0.65)";

/**
 * Municipal dashes — dark charcoal so they read on zero-count green and the
 * AQI ramp without competing with the lighter solid region/prefecture strokes.
 */
export const ADMIN_BORDER_MUNICIPALITY_COLOR = "rgba(15, 23, 42, 0.58)";

/** Regional close-zoom cap. National uses the interpolated stops (~0.9px). */
export const ADMIN_BORDER_MACRO_WIDTH = 1.8;
export const ADMIN_BORDER_MACRO_WIDTH_NATIONAL = 0.9;
export const ADMIN_BORDER_MACRO_WIDTH_STOPS: [number, number][] = [
  [3.5, 0.9],
  [5, 1.0],
  [8, 1.5],
  [11, 1.8],
];
/** Prefectural — thinner solid line. */
export const ADMIN_BORDER_PREFECTURE_WIDTH = 1.05;
export const ADMIN_BORDER_PREFECTURE_WIDTH_STOPS: [number, number][] = [
  [6, 0.75],
  [10, 1.05],
  [13, 1.15],
];
/** Municipal — dashed, slightly thinner than prefecture. */
export const ADMIN_BORDER_MUNICIPALITY_WIDTH = 0.85;
export const ADMIN_BORDER_MUNICIPALITY_WIDTH_STOPS: [number, number][] = [
  [8, 0.65],
  [12, 0.85],
];

export function adminLineWidthExpression(stops: [number, number][]): unknown[] {
  const expr: unknown[] = ["interpolate", ["linear"], ["zoom"]];
  for (const [z, w] of stops) expr.push(z, w);
  return expr;
}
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
