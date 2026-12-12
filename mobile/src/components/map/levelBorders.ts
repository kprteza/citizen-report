import type { MapRegionView } from "./types";
import type { MapCoordinate } from "./japanMapLimits";
import { simplifyRing } from "./mapBorderRender";
import { municipalityCodesInView, getMunicipalityBoundary, boundaryRings } from "../../regions/boundaries";
import {
  macroBorderLineRings,
  prefectureBorderLineRings,
} from "../../regions/boundaries/prefectureDisplay";
import type { HeatDisplayLayer } from "./mapBorderRender";

export type BorderLevel = "macro" | "prefecture" | "municipality";

/** Which packaged boundary set to draw for the active heat tier. */
export function borderLevelForHeatLayer(layer: HeatDisplayLayer): BorderLevel {
  if (layer === "macro") return "macro";
  if (layer === "prefecture") return "prefecture";
  return "municipality";
}

export function macroBorderLines(): MapCoordinate[][] {
  return macroBorderLineRings();
}

/** Stored municipality rings are already simplified. Do not chop them again per frame. */
const MUNICIPALITY_EPSILON = 0;

function municipalityLines(view: MapRegionView): MapCoordinate[][] {
  const lines: MapCoordinate[][] = [];
  for (const code of municipalityCodesInView(view)) {
    const shape = getMunicipalityBoundary(code);
    if (!shape) continue;
    for (const ring of boundaryRings(shape)) {
      const simplified = simplifyRing(ring, MUNICIPALITY_EPSILON);
      if (simplified.length >= 2) lines.push(simplified);
    }
  }
  return lines;
}

/**
 * Packaged boundaries for the current tier.
 * Macro and prefecture lines are simplified and kept in memory.
 * Municipality lines are the bundled shapes that overlap the viewport,
 * simplified — not the full 5MB national file pushed to the map at once.
 */
export function borderLinesForLevel(level: BorderLevel, view: MapRegionView): MapCoordinate[][] {
  if (level === "macro") return macroBorderLines();
  if (level === "prefecture") return prefectureBorderLineRings("detail");
  return municipalityLines(view);
}
