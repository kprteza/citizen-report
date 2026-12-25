import type { BoundaryShape } from "./types";
import { JAPAN_PREFECTURES } from "../catalog";
import { loadJapanTopology } from "./topology";

const municipalities: Record<string, BoundaryShape> = {};
const loadedPrefs = new Set<string>();
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

export function getLoadedMunicipalityBoundary(lgCode: string): BoundaryShape | undefined {
  return municipalities[lgCode];
}

export function municipalityPrefectureLoaded(prefCode: string): boolean {
  return loadedPrefs.has(prefCode);
}

export function hydrateMunicipalities(shapes: Record<string, BoundaryShape>): void {
  Object.assign(municipalities, shapes);
  for (const pref of JAPAN_PREFECTURES) loadedPrefs.add(pref.code);
  notify();
}

/** Test-only: drop loaded municipality rings so a later import is cold again. */
export function resetMunicipalityBoundariesForTests(): void {
  for (const key of Object.keys(municipalities)) delete municipalities[key];
  loadedPrefs.clear();
  inflight = null;
}

export function subscribeMunicipalityBoundaries(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(): void {
  for (const listener of listeners) listener();
}

/** All municipality rings live in the compact Japan TopoJSON. */
export async function loadMunicipalitiesForPrefectures(_codes: string[]): Promise<void> {
  if (loadedPrefs.size >= JAPAN_PREFECTURES.length) return;
  if (inflight) return inflight;
  inflight = loadJapanTopology({ municipalities: true }).finally(() => {
    inflight = null;
  });
  return inflight;
}

export async function loadAllMunicipalityBoundaries(): Promise<void> {
  await loadMunicipalitiesForPrefectures([]);
}
