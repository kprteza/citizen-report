import type { HeatCellView } from "./types";
import { hexColorWithAlpha } from "./mapColors";

/**
 * Solid bucket color so the dashboard matches the home map.
 * `opacity` is only for the short tier crossfade.
 */
export function heatCellFillColor(
  cell: HeatCellView,
  _isLit: boolean,
  opacity = 1,
): string {
  const hex = cell.color;
  const scale = Math.max(0, Math.min(1, opacity));
  if (hex.length !== 7 || scale >= 0.999) return hex;
  return hexColorWithAlpha(hex, scale);
}