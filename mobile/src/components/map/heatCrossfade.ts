import type { HeatCellView } from "./types";

export const HEAT_TIER_CROSSFADE_MS = 380;

export interface HeatTierCrossfade {
  progress: number;
  fromLayer: HeatCellView["layer"];
  fromCells: HeatCellView[];
}

/** Smoothstep 0→1 for tier crossfade weights. */
export function heatCrossfadeEase(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

export function heatCrossfadeWeights(progress: number): {
  incoming: number;
  outgoing: number;
} {
  const incoming = heatCrossfadeEase(progress);
  return { incoming, outgoing: 1 - incoming };
}