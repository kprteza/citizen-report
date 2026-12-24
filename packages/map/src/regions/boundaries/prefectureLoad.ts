import type { BoundaryShape } from "./types";

const prefectures: Record<string, BoundaryShape> = {};
let loaded = false;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

export function getLoadedPrefectureBoundary(code: string): BoundaryShape | undefined {
  return prefectures[code];
}

export function getLoadedPrefectures(): Record<string, BoundaryShape> {
  return prefectures;
}

export function prefectureBoundariesLoaded(): boolean {
  return loaded;
}

export function subscribePrefectureBoundaries(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(): void {
  for (const listener of listeners) listener();
}

/** Test-only: drop loaded rings so a later import is cold again. */
export function resetPrefectureBoundariesForTests(): void {
  for (const key of Object.keys(prefectures)) delete prefectures[key];
  loaded = false;
  inflight = null;
}

/** Load prefecture coastlines. National heat uses macro fills and does not wait on this. */
export async function loadPrefectureBoundaries(): Promise<void> {
  if (loaded) return;
  if (inflight) return inflight;
  inflight = import("./prefectures.generated.json").then((mod) => {
    Object.assign(prefectures, mod.default as unknown as Record<string, BoundaryShape>);
    loaded = true;
    inflight = null;
    notify();
  });
  return inflight;
}
