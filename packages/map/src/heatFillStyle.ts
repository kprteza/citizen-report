/**
 * Translucent Google Weather overlay. Dark ESRI Gray Canvas shows through
 * Japan; the canvas sea fill still hides Korea/China.
 */
export const HEAT_FILL_OPACITY = 0.42;
export const LAND_FILL_OPACITY = 0.38;

/** Thin shared border, Strong-Motion-style. */
export const HEAT_BORDER_COLOR = "rgba(196, 206, 218, 0.42)";
export const HEAT_BORDER_WIDTH = 0.7;

export function heatCellFillColor(cell: { color: string }, _isLit: boolean, _opacity = 1): string {
  return cell.color;
}

/**
 * Heat fill alpha. `count < 0` means counts have not loaded — punch Japan but
 * do not paint the zero-report green.
 */
export function heatOverlayOpacity(count: number, crossfade = 1): number {
  const scale = Math.max(0, Math.min(1, crossfade));
  if (count < 0) return 0;
  if (count <= 0) return LAND_FILL_OPACITY * scale;
  return HEAT_FILL_OPACITY * scale;
}
