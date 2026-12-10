import type { HeatCellView } from "./types";
import { hexColorWithAlpha } from "./mapColors";

const TIER_ALPHA: Record<HeatCellView["layer"], number> = {
  macro: 0x7a / 255,
  prefecture: 0x85 / 255,
  municipality: 0x94 / 255,
};

const EMPTY_FILL = "rgba(148, 163, 184, 0.05)";

/** Lit heat fill with optional opacity scale (tier crossfade). */
export function heatCellFillColor(
  cell: HeatCellView,
  isLit: boolean,
  opacity = 1,
): string {
  if (!isLit) return EMPTY_FILL;
  const hex = cell.color;
  if (hex.length !== 7) return hex;
  const scale = Math.max(0, Math.min(1, opacity));
  return hexColorWithAlpha(hex, TIER_ALPHA[cell.layer] * scale);
}