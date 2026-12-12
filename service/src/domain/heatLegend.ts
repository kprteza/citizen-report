/**
 * Same incident buckets as the mobile map (`DENSITY_BUCKETS` / `countToColor`).
 * The home-page preview and the dashboard must not drift apart.
 */
export const HEAT_LEGEND = [
  { max: 0, color: "#64748b" },
  { max: 10, color: "#3b82f6" },
  { max: 100, color: "#06b6d4" },
  { max: 1000, color: "#f59e0b" },
  { max: 10000, color: "#ef4444" },
  { max: Number.POSITIVE_INFINITY, color: "#991b1b" },
] as const;

export function heatColor(count: number): string {
  for (const bucket of HEAT_LEGEND) {
    if (count <= bucket.max) return bucket.color;
  }
  return HEAT_LEGEND[HEAT_LEGEND.length - 1]!.color;
}

/** Hours before now for the dashboard time chips. `all` means no cutoff. */
export function heatSinceIso(range: "24h" | "7d" | "30d" | "all", now = Date.now()): string | null {
  if (range === "all") return null;
  const hours = range === "24h" ? 24 : range === "7d" ? 24 * 7 : 24 * 30;
  return new Date(now - hours * 3_600_000).toISOString();
}
