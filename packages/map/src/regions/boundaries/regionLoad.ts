import type { BoundaryShape } from "./types";

const regions: Record<string, BoundaryShape> = {};

export function getLoadedRegionBoundary(code: string): BoundaryShape | undefined {
  return regions[code];
}

export function getLoadedRegions(): Record<string, BoundaryShape> {
  return regions;
}

export function hydrateRegions(shapes: Record<string, BoundaryShape>): void {
  Object.assign(regions, shapes);
}

/** Test-only: drop loaded region rings. */
export function resetRegionsForTests(): void {
  for (const key of Object.keys(regions)) delete regions[key];
}
