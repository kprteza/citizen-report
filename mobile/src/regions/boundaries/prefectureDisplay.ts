import { JAPAN_PREFECTURES } from "../catalog";
import type { BoundaryShape, CompactRing } from "./types";
import { toMapRing } from "./types";
import displayData from "./prefectureDisplay.generated.json";
import prefectureData from "./prefectures.generated.json";
import type { MapCoordinate } from "../../components/map/japanMapLimits";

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
  };
}

const bundle = displayData as unknown as DisplayBundle;
const prefectures = prefectureData as unknown as Record<string, BoundaryShape>;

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

export function prefectureFillRingMap(
  lod: PrefectureDisplayLod,
): Map<string, MapCoordinate[][]> {
  return new Map(prefectureFillEntries(lod).map((entry) => [entry.code, entry.rings]));
}

export function prefectureFillEntries(lod: PrefectureDisplayLod): PrefectureFillEntry[] {
  if (lod === "detail") {
    return JAPAN_PREFECTURES.flatMap((pref) => {
      const shape = prefectures[pref.code];
      if (!shape) return [];
      return [{ code: pref.code, rings: boundaryRings(shape) }];
    });
  }

  const fills = bundle.lod[lod].fills;
  return JAPAN_PREFECTURES.flatMap((pref) => {
    const rings = fills[pref.code];
    if (!rings?.length) return [];
    return [{ code: pref.code, rings: toMapRings(rings) }];
  });
}

/** Full-resolution linework at every zoom; only land fill uses LOD. */
export function prefectureBorderLineLod(_displayLod: PrefectureDisplayLod): PrefectureDisplayLod {
  return "detail";
}

export function prefectureBorderLineRings(displayLod: PrefectureDisplayLod): MapCoordinate[][] {
  const lineLod = prefectureBorderLineLod(displayLod);
  const lines =
    lineLod === "detail" ? bundle.lod.detail.lines : bundle.lod[lineLod].lines;
  return toMapRings(lines);
}