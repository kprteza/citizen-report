import type { HeatCellView } from "./types";

/**
 * Heat sits on top of the base map. Opaque fills hid the streets.
 * About half lets roads, terrain, and labels read through.
 */
export const HEAT_FILL_OPACITY = 0.55;

/** Thin edge so neighboring areas meet without a dark jagged stroke. */
export const HEAT_BORDER_COLOR = "rgba(248, 250, 252, 0.55)";
export const HEAT_BORDER_WIDTH = 0.8;

export function heatCellFillColor(cell: HeatCellView, _isLit: boolean, _opacity = 1): string {
  return cell.color;
}

/** Zero areas draw no fill. Crossfade scales the overlay, not a second color. */
export function heatOverlayOpacity(count: number, crossfade = 1): number {
  if (count <= 0) return 0;
  const scale = Math.max(0, Math.min(1, crossfade));
  return HEAT_FILL_OPACITY * scale;
}
