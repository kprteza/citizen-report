import {
  MACRO_HEAT_MIN_AREA_SQ_KM,
  PREFECTURE_HEAT_MIN_AREA_SQ_KM,
  viewportAreaSqKm,
} from "../../domain/mapDensity";
import type { MapCoordinate } from "./japanMapLimits";
import type { HeatCellView, MapRegionView } from "./types";
import type { PrefectureDisplayLod } from "../../regions/boundaries/prefectureDisplay";
import {
  ADMIN_BORDER_COLOR,
  ADMIN_BORDER_MACRO_COLOR,
  ADMIN_BORDER_MACRO_WIDTH_NATIONAL,
  ADMIN_BORDER_MUNICIPALITY_COLOR,
  ADMIN_BORDER_MUNICIPALITY_LEAFLET_DASH,
  ADMIN_BORDER_MUNICIPALITY_WIDTH,
  ADMIN_BORDER_PREFECTURE_WIDTH,
  adminBorderKind,
  adminMacroLineOpacity,
  adminMunicipalityLineOpacity,
  adminPrefectureLineOpacity,
} from "../../../../packages/map/src/adminBorders";
import { PREFECTURE_BORDER_COLOR } from "./prefectureBorders";

export type HeatDisplayLayer = HeatCellView["layer"] | "pins";

export function prefectureDisplayLodForView(view: MapRegionView): PrefectureDisplayLod {
  const area = viewportAreaSqKm(view);
  if (area >= MACRO_HEAT_MIN_AREA_SQ_KM) return "national";
  if (area >= PREFECTURE_HEAT_MIN_AREA_SQ_KM) return "regional";
  return "detail";
}

/** Heat polygon rings match the active heat tier, not only viewport area (avoids tier/LOD skew). */
export function geometryLodForHeatLayer(
  layer: HeatCellView["layer"] | "pins",
): PrefectureDisplayLod {
  if (layer === "macro") return "national";
  // A prefecture that fills the screen needs the full coastline, not the zoomed-out simplification.
  return "detail";
}

function perpDistance(p: MapCoordinate, a: MapCoordinate, b: MapCoordinate): number {
  const x = p.longitude;
  const y = p.latitude;
  const x1 = a.longitude;
  const y1 = a.latitude;
  const x2 = b.longitude;
  const y2 = b.latitude;
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (dx === 0 && dy === 0) {
    return Math.hypot(x - x1, y - y1);
  }
  const t = ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy);
  const clamped = Math.max(0, Math.min(1, t));
  const px = x1 + clamped * dx;
  const py = y1 + clamped * dy;
  return Math.hypot(x - px, y - py);
}

/** Douglas–Peucker in degree space — good enough for JP latitudes at screen simplification. */
export function simplifyRing(ring: MapCoordinate[], epsilon: number): MapCoordinate[] {
  if (epsilon <= 0 || ring.length <= 3) return ring;
  let dmax = 0;
  let index = 0;
  const end = ring.length - 1;
  for (let i = 1; i < end; i++) {
    const d = perpDistance(ring[i]!, ring[0]!, ring[end]!);
    if (d > dmax) {
      index = i;
      dmax = d;
    }
  }
  if (dmax > epsilon) {
    const left = simplifyRing(ring.slice(0, index + 1), epsilon);
    const right = simplifyRing(ring.slice(index), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [ring[0]!, ring[end]!];
}

export function simplifyEpsilonForView(view: MapRegionView): number {
  const area = viewportAreaSqKm(view);
  if (area >= MACRO_HEAT_MIN_AREA_SQ_KM) return 0.11;
  if (area >= PREFECTURE_HEAT_MIN_AREA_SQ_KM) return 0.035;
  return 0;
}

/** Leaflet screen-space simplification (higher at wide zoom). */
export function leafletSmoothFactorForView(view: MapRegionView): number {
  const area = viewportAreaSqKm(view);
  if (area >= MACRO_HEAT_MIN_AREA_SQ_KM) return 2.8;
  if (area >= PREFECTURE_HEAT_MIN_AREA_SQ_KM) return 1.4;
  if (area >= 120) return 0.85;
  return 0.35;
}

export interface PrefectureBorderDisplay {
  lod: PrefectureDisplayLod;
  showLines: boolean;
  strokeWidth: number;
  strokeColor: string;
}

/** Precomputed border lines always on; prefecture-tier heat uses fill-only polygons. */
export function prefectureBorderDisplay(
  view: MapRegionView,
  heatLayer: HeatDisplayLayer,
): PrefectureBorderDisplay {
  const lod =
    heatLayer === "pins" ? prefectureDisplayLodForView(view) : geometryLodForHeatLayer(heatLayer);
  const subtle = heatLayer === "municipality" || heatLayer === "pins";
  const strokeWidth = heatLayer === "macro" ? 1.5 : heatLayer === "prefecture" ? 1.15 : 0.8;
  return {
    lod,
    showLines: adminPrefectureLineOpacity(heatLayer, heatLayer === "pins") > 0,
    strokeWidth,
    strokeColor: subtle ? "rgba(148, 163, 184, 0.28)" : PREFECTURE_BORDER_COLOR,
  };
}

export function prepareRingsForView(
  rings: MapCoordinate[][],
  view: MapRegionView,
): MapCoordinate[][] {
  const epsilon = simplifyEpsilonForView(view);
  if (epsilon <= 0) return rings;
  return rings.map((ring) => (ring.length > 3 ? simplifyRing(ring, epsilon) : ring));
}

export function resolveHeatDisplayLayer(
  showPins: boolean,
  heatCells: HeatCellView[],
): HeatDisplayLayer {
  if (showPins) return "pins";
  return heatCells[0]?.layer ?? "macro";
}

export function heatPolygonStroke(
  cell: HeatCellView,
  _view: MapRegionView,
  _isLit: boolean,
  heatLayer?: HeatDisplayLayer,
): { color: string; width: number; dashArray?: string } {
  const kind = adminBorderKind(
    cell.layer,
    heatLayer === "macro" || heatLayer === "prefecture" ? heatLayer : "municipality",
  );
  const sheet = heatLayer ?? "municipality";
  const street = sheet === "pins";
  if (kind === "macro") {
    const visible = adminMacroLineOpacity(sheet, street) > 0;
    return {
      color: visible ? ADMIN_BORDER_MACRO_COLOR : "rgba(255, 255, 255, 0)",
      width: ADMIN_BORDER_MACRO_WIDTH_NATIONAL,
    };
  }
  if (kind === "prefecture") {
    const visible = adminPrefectureLineOpacity(sheet, street) > 0;
    return {
      color: visible ? ADMIN_BORDER_COLOR : "rgba(196, 206, 218, 0)",
      width: ADMIN_BORDER_PREFECTURE_WIDTH,
    };
  }
  const visible = adminMunicipalityLineOpacity(sheet, street) > 0;
  return {
    color: visible ? ADMIN_BORDER_MUNICIPALITY_COLOR : "rgba(15, 23, 42, 0)",
    width: ADMIN_BORDER_MUNICIPALITY_WIDTH,
    dashArray: ADMIN_BORDER_MUNICIPALITY_LEAFLET_DASH,
  };
}
