/**
 * Heat sits on dark charcoal land. Fills are nearly opaque because street
 * tiles stay off until pin zoom — the vector land is the map until then.
 */
export const HEAT_FILL_OPACITY = 0.9;
export const LAND_FILL_OPACITY = 0.94;

/** Thin shared border, Strong-Motion-style. */
export const HEAT_BORDER_COLOR = "rgba(196, 206, 218, 0.42)";
export const HEAT_BORDER_WIDTH = 0.7;

export function heatCellFillColor(cell: { color: string }, _isLit: boolean, _opacity = 1): string {
  return cell.color;
}

/** Zero-count land still paints charcoal so Japan is never a hole in the sea. */
export function heatOverlayOpacity(count: number, crossfade = 1): number {
  const scale = Math.max(0, Math.min(1, crossfade));
  if (count <= 0) return LAND_FILL_OPACITY * scale;
  return HEAT_FILL_OPACITY * scale;
}
