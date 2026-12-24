import {
  boundaryLabel,
  boundaryRings,
  getMunicipalityBoundary,
  getPrefectureBoundary,
  macroLabelCoordinate,
} from "../../regions/boundaries";
import {
  type PrefectureDisplayLod,
  macroFillRings,
  prefectureFillRingMap,
} from "../../regions/boundaries/prefectureDisplay";
import type { MapCoordinate } from "./japanMapLimits";
import type { HeatCellView } from "./types";

export interface HeatPolygonPart {
  cell: HeatCellView;
  partId: string;
  rings: MapCoordinate[][];
  label?: MapCoordinate;
}

/** Macro/prefecture heat uses the same LOD rings as the land base layer; muni uses bundled shapes. */
export function buildHeatPolygonParts(
  cells: HeatCellView[],
  geometryLod: PrefectureDisplayLod,
): HeatPolygonPart[] {
  const needsPrefFills = cells.some((cell) => cell.layer === "prefecture");
  const prefByCode = needsPrefFills ? prefectureFillRingMap(geometryLod) : new Map();

  return cells.flatMap((cell) => {
    if (cell.layer === "macro") {
      const rings = macroFillRings(cell.id);
      if (!rings.length) return [];
      return [
        {
          cell,
          partId: cell.id,
          rings,
          label: macroLabelCoordinate(cell.id),
        },
      ];
    }

    if (cell.layer === "prefecture") {
      const rings = prefByCode.get(cell.id);
      const shape = getPrefectureBoundary(cell.id);
      if (!rings && !shape) return [];
      return [
        {
          cell,
          partId: cell.id,
          rings: rings ?? boundaryRings(shape!),
          label: shape ? boundaryLabel(shape) : undefined,
        },
      ];
    }

    const shape = getMunicipalityBoundary(cell.id);
    if (!shape) return [];
    return [
      {
        cell,
        partId: cell.id,
        rings: boundaryRings(shape),
        label: boundaryLabel(shape),
      },
    ];
  });
}