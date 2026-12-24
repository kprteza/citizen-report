import { JAPAN_PREFECTURES } from "../catalog";
import type { BoundaryShape, CompactRing } from "./types";
import { toMapRing } from "./types";
import displayData from "./prefectureDisplay.generated.json";
import { getLoadedPrefectureBoundary } from "./prefectureLoad";
import { getLoadedRegionBoundary, getLoadedRegions } from "./regionLoad";
import type { MapCoordinate } from "./types";

export type PrefectureDisplayLod = "national" | "regional" | "detail";

interface LodFillPack {
  fills: Record<string, CompactRing[]>;
  lines: CompactRing[];
}

interface DisplayBundle {
  version: number;
  lod: {
    national: LodFillPack;
    regional: LodFillPack;
    detail: { lines: CompactRing[] };
    macro?: { lines: CompactRing[]; fills?: Record<string, CompactRing[]> };
  };
}

const bundle = displayData as unknown as DisplayBundle;

function boundaryRings(shape: BoundaryShape): MapCoordinate[][] {
  return shape.rings.map((ring) => toMapRing(ring));
}

function toMapRings(rings: CompactRing[]): MapCoordinate[][] {
  return rings.map((ring) => toMapRing(ring));
}

export interface PrefectureFillEntry {
  code: string;
  rings: MapCoordinate[][];
}

export function prefectureFillRingMap(lod: PrefectureDisplayLod): Map<string, MapCoordinate[][]> {
  return new Map(prefectureFillEntries(lod).map((entry) => [entry.code, entry.rings]));
}

function sourcePrefectureFills(): PrefectureFillEntry[] {
  return JAPAN_PREFECTURES.flatMap((pref) => {
    const shape = getLoadedPrefectureBoundary(pref.code);
    if (!shape) return [];
    return [{ code: pref.code, rings: boundaryRings(shape) }];
  });
}

export function prefectureFillEntries(lod: PrefectureDisplayLod): PrefectureFillEntry[] {
  // Every tier uses the same prefecture coastline. A coarser copy made the
  // edge jump when the heat tier changed.
  if (
    lod === "detail" ||
    !bundle.lod[lod]?.fills ||
    Object.keys(bundle.lod[lod].fills).length === 0
  ) {
    return sourcePrefectureFills();
  }

  const fills = bundle.lod[lod].fills;
  return JAPAN_PREFECTURES.flatMap((pref) => {
    const rings = fills[pref.code];
    if (!rings?.length) return [];
    return [{ code: pref.code, rings: toMapRings(rings) }];
  });
}

/** Linework follows the active zoom tier. Detail coasts stay off the national frame. */
export function prefectureBorderLineLod(displayLod: PrefectureDisplayLod): PrefectureDisplayLod {
  return displayLod;
}

/** Outer boundaries of the nine regions — the same rings as the region fill. */
export function macroBorderLineRings(): MapCoordinate[][] {
  const loaded = Object.values(getLoadedRegions());
  if (loaded.length) return loaded.flatMap((shape) => boundaryRings(shape));
  const stored = bundle.lod.macro?.lines ?? [];
  if (stored.length) return toMapRings(stored);
  const fills = bundle.lod.macro?.fills ?? {};
  return Object.values(fills).flatMap((rings) => toMapRings(rings));
}

/** Dissolved region polygon (islands included). Same coordinates as the region border. */
export function macroFillRings(macroCode: string): MapCoordinate[][] {
  const loaded = getLoadedRegionBoundary(macroCode);
  if (loaded) return boundaryRings(loaded);
  const rings = bundle.lod.macro?.fills?.[macroCode];
  return rings?.length ? toMapRings(rings) : [];
}

export function prefectureBorderLineRings(displayLod: PrefectureDisplayLod): MapCoordinate[][] {
  if (displayLod === "national") return macroBorderLineRings();
  const stored = displayLod === "detail" ? bundle.lod.detail.lines : bundle.lod[displayLod].lines;
  if (stored.length) return toMapRings(stored);
  // Same vertices as the prefecture fill. A second simplification was what made
  // the stroke miss the coast and look jagged.
  return JAPAN_PREFECTURES.flatMap((pref) => {
    const shape = getLoadedPrefectureBoundary(pref.code);
    return shape ? boundaryRings(shape) : [];
  });
}
