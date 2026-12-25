import type { HeatCellLayer } from "./mapDensity";
import type { MapRegionView } from "./mapView";
import { loadMunicipalitiesForPrefectures, loadPrefectureBoundaries } from "./regions/boundaries";
import {
  COVERAGE_ENTER,
  type CoverageSample,
  municipalityPrefecturesNeeded,
  sampleMunicipalityCoverage,
  samplePrefectureCoverage,
  sampleRegionCoverage,
  sampleSoloPrefecture,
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
  /** Exclusive mainland-fit / in-prefecture-center camera. See {@link sampleSoloPrefecture}. */
  soloPrefecture: CoverageSample;
}

/** A sample covers the camera when its clipped land is known and at least 50%. */
export function canEnterTier(sample: CoverageSample, threshold = COVERAGE_ENTER): boolean {
  return sample.known && sample.value >= threshold;
}

/**
 * Same 50% line as {@link canEnterTier}. Kept so call sites that said "still
 * covered" keep compiling; zoom-in and zoom-out now share one threshold.
 */
export function stillCovered(sample: CoverageSample, threshold = COVERAGE_ENTER): boolean {
  if (sample.known) return sample.value >= threshold;
  return sample.upperBound >= threshold;
}

export function sampleMapTier(view: MapRegionView): MapTierSamples {
  return {
    region: sampleRegionCoverage(view),
    prefecture: samplePrefectureCoverage(view),
    municipality: sampleMunicipalityCoverage(view),
    soloPrefecture: sampleSoloPrefecture(view),
  };
}

/**
 * Pure camera → tier. `_current` is ignored so a fast pinch and a slow
 * step-by-step zoom to the same (bounds, zoom) always land on the same tier.
 * Missing rings refuse a finer tier until they load (`known`).
 */
export function evaluateMapTier(_current: MapTierState, samples: MapTierSamples): MapTierState {
  const { region, prefecture, municipality, soloPrefecture } = samples;
  let heat: HeatCellLayer;
  if (canEnterTier(prefecture) || canEnterTier(soloPrefecture)) heat = "municipality";
  else if (canEnterTier(region)) heat = "prefecture";
  else heat = "macro";
  const pins = heat === "municipality" && canEnterTier(municipality);
  return { heat, pins };
}

/**
 * Tier for a settled camera. Same viewport always yields the same result;
 * `_current` is not an input.
 */
export function resolveMapTier(_current: MapTierState, view: MapRegionView): MapTierState {
  return evaluateMapTier(_current, sampleMapTier(view));
}

/** Load municipality rings once a prefecture bbox might cross the 50% line. */
export function needsMunicipalityGeometry(view: MapRegionView): boolean {
  return (
    samplePrefectureCoverage(view).upperBound >= COVERAGE_ENTER ||
    sampleSoloPrefecture(view).upperBound >= COVERAGE_ENTER
  );
}

/** Prefetch the rings the current camera needs, ignoring already-warm chunks. */
export async function loadGeometryForView(view: MapRegionView): Promise<void> {
  const finer =
    samplePrefectureCoverage(view).upperBound >= COVERAGE_ENTER ||
    sampleSoloPrefecture(view).upperBound >= COVERAGE_ENTER;
  if (!finer) return;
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
