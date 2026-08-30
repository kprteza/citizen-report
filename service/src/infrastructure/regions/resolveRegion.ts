import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { GeoPoint } from "../../domain/geo.js";
import { macroRegionForPrefecture } from "./macroRegions.js";

type CompactRing = [number, number][];
type Bbox = [number, number, number, number];

interface BoundaryShape {
  rings: CompactRing[];
  bbox: Bbox;
}

interface MunicipalityIndexEntry {
  lgCode: string;
  prefectureCode: string;
  bbox: Bbox;
  latitude: number;
  longitude: number;
}

export interface ResolvedRegion {
  macroRegionCode: string;
  prefectureCode: string;
  municipalityLgCode: string;
}

const here = dirname(fileURLToPath(import.meta.url));
const dataDir = join(here, "../../../data");

let prefectures: Record<string, BoundaryShape> | null = null;
let municipalities: MunicipalityIndexEntry[] | null = null;

function loadData(): void {
  if (prefectures && municipalities) return;
  prefectures = JSON.parse(
    readFileSync(join(dataDir, "prefectures.json"), "utf8"),
  ) as Record<string, BoundaryShape>;
  municipalities = JSON.parse(
    readFileSync(join(dataDir, "municipalities-index.json"), "utf8"),
  ) as MunicipalityIndexEntry[];
}

export function resetRegionDataCache(): void {
  prefectures = null;
  municipalities = null;
}

function pointInRing(lat: number, lng: number, ring: CompactRing): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [yi, xi] = ring[i]!;
    const [yj, xj] = ring[j]!;
    const intersect =
      yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInShape(shape: BoundaryShape, lat: number, lng: number): boolean {
  const [minLat, minLng, maxLat, maxLng] = shape.bbox;
  if (lat < minLat || lat > maxLat || lng < minLng || lng > maxLng) return false;
  const [outer, ...holes] = shape.rings;
  if (!outer || !pointInRing(lat, lng, outer)) return false;
  return !holes.some((hole) => pointInRing(lat, lng, hole));
}

function bboxArea(bbox: Bbox): number {
  const [minLat, minLng, maxLat, maxLng] = bbox;
  return Math.abs(maxLat - minLat) * Math.abs(maxLng - minLng);
}

function distanceSq(a: GeoPoint, b: GeoPoint): number {
  const dLat = a.latitude - b.latitude;
  const dLng = a.longitude - b.longitude;
  return dLat * dLat + dLng * dLng;
}

export function prefectureCodeForPoint(point: GeoPoint): string | undefined {
  loadData();
  for (const [code, shape] of Object.entries(prefectures!)) {
    if (pointInShape(shape, point.latitude, point.longitude)) return code;
  }
  return undefined;
}

export function municipalityLgCodeForPoint(point: GeoPoint): string | undefined {
  loadData();
  const pref = prefectureCodeForPoint(point);
  const pool = pref
    ? municipalities!.filter((m) => m.prefectureCode === pref)
    : municipalities!;

  const inBbox = pool.filter((m) => {
    const [minLat, minLng, maxLat, maxLng] = m.bbox;
    return (
      point.latitude >= minLat &&
      point.latitude <= maxLat &&
      point.longitude >= minLng &&
      point.longitude <= maxLng
    );
  });

  if (inBbox.length === 1) return inBbox[0]!.lgCode;
  if (inBbox.length > 1) {
    inBbox.sort((a, b) => bboxArea(a.bbox) - bboxArea(b.bbox));
    return inBbox[0]!.lgCode;
  }

  let best = pool[0];
  let bestDist = Infinity;
  for (const m of pool) {
    const d = distanceSq(point, m);
    if (d < bestDist) {
      bestDist = d;
      best = m;
    }
  }
  return best?.lgCode;
}

/** Resolves macro / prefecture / municipality codes for a report location. */
export function resolveRegion(point: GeoPoint): ResolvedRegion {
  loadData();
  const prefectureCode =
    prefectureCodeForPoint(point) ??
    municipalities!.reduce(
      (best, m) => {
        const d = distanceSq(point, m);
        return d < best.d ? { code: m.prefectureCode, d } : best;
      },
      { code: "tokyo", d: Infinity },
    ).code;

  const municipalityLgCode =
    municipalityLgCodeForPoint(point) ??
    municipalities!.find((m) => m.prefectureCode === prefectureCode)?.lgCode ??
    "131016";

  const macroRegionCode = macroRegionForPrefecture(prefectureCode) ?? "kanto";

  return { macroRegionCode, prefectureCode, municipalityLgCode };
}

export function municipalityBbox(lgCode: string): Bbox | undefined {
  loadData();
  return municipalities!.find((m) => m.lgCode === lgCode)?.bbox;
}

export function prefectureBbox(code: string): Bbox | undefined {
  loadData();
  return prefectures![code]?.bbox;
}
