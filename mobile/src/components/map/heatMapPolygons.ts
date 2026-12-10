import {
  boundaryLabel,
  boundaryRings,
  getMacroBoundary,
  getMunicipalityBoundary,
  getPrefectureBoundary,
} from "../../regions/boundaries";
import {
  type PrefectureDisplayLod,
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
  const prefByCode = prefectureFillRingMap(geometryLod);

  return cells.flatMap((cell) => {
    if (cell.layer === "municipality" && cell.count <= 0) return [];

    if (cell.layer === "macro") {
      return getMacroBoundary(cell.id).map((shape) => ({
        cell,
        partId: shape.partId,
        rings: prefByCode.get(shape.partId) ?? boundaryRings(shape),
        label: boundaryLabel(shape),
      }));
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