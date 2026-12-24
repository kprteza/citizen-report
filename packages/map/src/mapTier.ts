import type { HeatCellLayer } from "./mapDensity";
import type { MapRegionView } from "./mapView";
import { loadMunicipalitiesForPrefectures, loadPrefectureBoundaries } from "./regions/boundaries";
import {
  COVERAGE_ENTER,
  COVERAGE_EXIT,
  type CoverageSample,
  municipalityPrefecturesNeeded,
  sampleMunicipalityCoverage,
  samplePrefectureCoverage,
  sampleRegionCoverage,
} from "./viewportCoverage";

export type { CoverageSample };

export interface MapTierState {
  heat: HeatCellLayer;
  pins: boolean;
}

export interface MapTierSamples {
  region: CoverageSample;
  prefecture: CoverageSample;
  municipality: CoverageSample;
}

/** Enter a finer tier only from confirmed polygon coverage. */
export function canEnterTier(sample: CoverageSample, threshold = COVERAGE_ENTER): boolean {
  return sample.known && sample.value >= threshold;
}

/**
 * Stay on a finer tier unless coverage is known to be under the exit line.
 * A bbox upper bound below the line is also enough to leave (bbox overestimates).
 * Completely unknown coverage (no bound) does not step out.
 */
export function stillCovered(sample: CoverageSample, threshold = COVERAGE_EXIT): boolean {
  if (sample.known) return sample.value >= threshold;
  return sample.upperBound >= threshold;
}

export function sampleMapTier(view: MapRegionView): MapTierSamples {
  return {
    region: sampleRegionCoverage(view),
    prefecture: samplePrefectureCoverage(view),
    municipality: sampleMunicipalityCoverage(view),
  };
}

/**
 * One-pass heat + pin decision. Fast pinches that skip intermediate frames
 * land on the same tier as a slow zoom through every step.
 */
export function evaluateMapTier(current: MapTierState, samples: MapTierSamples): MapTierState {
  const { region, prefecture, municipality } = samples;

  let heat: HeatCellLayer;
  if (current.heat === "municipality") {
    if (stillCovered(prefecture)) heat = "municipality";
    else if (stillCovered(region)) heat = "prefecture";
    else heat = "macro";
  } else if (current.heat === "prefecture") {
    if (canEnterTier(prefecture)) heat = "municipality";
    else if (stillCovered(region)) heat = "prefecture";
    else heat = "macro";
  } else if (canEnterTier(prefecture)) {
    heat = "municipality";
  } else if (canEnterTier(region)) {
    heat = "prefecture";
  } else {
    heat = "macro";
  }

  let pins = false;
  if (heat === "municipality") {
    pins = current.pins ? stillCovered(municipality) : canEnterTier(municipality);
  }

  return { heat, pins };
}

/**
 * Tier for a settled camera. Same `(bounds, zoom, viewport)` + prior tier
 * always yields the same result; missing lazy geometry refuses to enter a
 * finer tier and refuses to leave one until the rings arrive.
 */
export function resolveMapTier(current: MapTierState, view: MapRegionView): MapTierState {
  return evaluateMapTier(current, sampleMapTier(view));
}

/** Load municipality rings once a prefecture bbox might cross the 45% line. */
export function needsMunicipalityGeometry(view: MapRegionView): boolean {
  return samplePrefectureCoverage(view).upperBound >= COVERAGE_EXIT;
}

/** Prefetch the rings the current camera needs, ignoring already-warm chunks. */
export async function loadGeometryForView(view: MapRegionView): Promise<void> {
  await loadPrefectureBoundaries();
  if (!needsMunicipalityGeometry(view)) return;
  await loadMunicipalitiesForPrefectures(municipalityPrefecturesNeeded(view));
}

/**
 * Generation-guarded settle: a newer camera invalidates in-flight loads so a
 * stale chunk cannot overwrite a later pinch.
 */
export function createMapTierSession() {
  let gen = 0;
  return {
    begin(): number {
      return ++gen;
    },
    isCurrent(token: number): boolean {
      return token === gen;
    },
    async settle(current: MapTierState, view: MapRegionView): Promise<MapTierState | null> {
      const token = ++gen;
      await loadGeometryForView(view);
      if (token !== gen) return null;
      return resolveMapTier(current, view);
    },
  };
}
