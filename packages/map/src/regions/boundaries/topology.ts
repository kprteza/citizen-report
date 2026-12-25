import type { BoundaryBbox, BoundaryShape, CompactRing } from "./types";
import { JAPAN_PREFECTURES } from "../catalog";
import { hydratePrefectures } from "./prefectureLoad";
import { hydrateMunicipalities } from "./municipalityLoad";
import { hydrateRegions } from "./regionLoad";

interface TopoTransform {
  scale: [number, number];
  translate: [number, number];
}

interface TopoGeometry {
  type: string;
  id?: string;
  arcs?: unknown;
}

interface TopoObject {
  type: string;
  geometries: TopoGeometry[];
}

export interface JapanTopology {
  type: string;
  transform?: TopoTransform;
  arcs: number[][][];
  objects: {
    regions: TopoObject;
    prefectures: TopoObject;
    municipalities: TopoObject;
  };
}

function samePoint(a: [number, number], b: [number, number]): boolean {
  return a[0] === b[0] && a[1] === b[1];
}

function pushUnique(ring: CompactRing, pt: [number, number]): void {
  const last = ring[ring.length - 1];
  if (last && samePoint(last, pt)) return;
  ring.push(pt);
}

function decodeArc(topology: JapanTopology, index: number, cache: CompactRing[]): CompactRing {
  const reverse = index < 0;
  const abs = reverse ? ~index : index;
  if (cache[abs]) {
    const cached = cache[abs]!;
    return reverse ? cached.slice().reverse() : cached;
  }
  const raw = topology.arcs[abs] ?? [];
  const transform = topology.transform;
  const ring: CompactRing = [];
  let x = 0;
  let y = 0;
  for (const point of raw) {
    x += point[0] ?? 0;
    y += point[1] ?? 0;
    if (transform) {
      const lng = x * transform.scale[0] + transform.translate[0];
      const lat = y * transform.scale[1] + transform.translate[1];
      pushUnique(ring, [lat, lng]);
    } else {
      pushUnique(ring, [y, x]);
    }
  }
  cache[abs] = ring;
  return reverse ? ring.slice().reverse() : ring;
}

function stitchRing(
  topology: JapanTopology,
  arcIndexes: number[],
  cache: CompactRing[],
): CompactRing {
  const ring: CompactRing = [];
  for (const index of arcIndexes) {
    const pts = decodeArc(topology, index, cache);
    let start = 0;
    if (ring.length && pts.length && samePoint(ring[ring.length - 1]!, pts[0]!)) start = 1;
    for (let i = start; i < pts.length; i++) pushUnique(ring, pts[i]!);
  }
  if (ring.length > 1 && samePoint(ring[0]!, ring[ring.length - 1]!)) ring.pop();
  return ring;
}

function signedArea(ring: CompactRing): number {
  let area = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [y0, x0] = ring[j]!;
    const [y1, x1] = ring[i]!;
    area += x0 * y1 - x1 * y0;
  }
  return area / 2;
}

function ensureCcw(ring: CompactRing): CompactRing {
  if (signedArea(ring) < 0) ring.reverse();
  return ring;
}

function exteriorFromPolygon(topology: JapanTopology, rings: number[][], cache: CompactRing[]): CompactRing | null {
  if (!rings.length) return null;
  const ring = stitchRing(topology, rings[0]!, cache);
  return ring.length >= 3 ? ensureCcw(ring) : null;
}

/**
 * Decode TopoJSON Polygon / MultiPolygon arcs into fill rings.
 * Only exterior rings are kept — hole rings from mergeArcs (lakes, leftover
 * interior arcs) must not be flattened into the same Leaflet polygon, which
 * treats every ring after the first as an evenodd hole and rips triangles
 * out of the land.
 */
function ringsFromArcs(
  topology: JapanTopology,
  arcs: unknown,
  cache: CompactRing[],
): CompactRing[] {
  if (!Array.isArray(arcs) || arcs.length === 0) return [];
  const first = arcs[0];
  if (typeof first === "number") {
    const ring = stitchRing(topology, arcs as number[], cache);
    return ring.length >= 3 ? [ensureCcw(ring)] : [];
  }
  if (Array.isArray(first) && typeof first[0] === "number") {
    const ring = exteriorFromPolygon(topology, arcs as number[][], cache);
    return ring ? [ring] : [];
  }
  const rings: CompactRing[] = [];
  for (const polygon of arcs as unknown[]) {
    rings.push(...ringsFromArcs(topology, polygon, cache));
  }
  return rings;
}

function bboxOf(rings: CompactRing[]): BoundaryBbox {
  let minLat = 90;
  let maxLat = -90;
  let minLng = 180;
  let maxLng = -180;
  for (const ring of rings) {
    for (const [lat, lng] of ring) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
    }
  }
  return [minLat, minLng, maxLat, maxLng];
}

function centroid(rings: CompactRing[]): [number, number] {
  const ring = rings.reduce(
    (best, next) => (next.length > best.length ? next : best),
    rings[0] ?? [],
  );
  if (!ring.length) return [36.2, 138];
  let lat = 0;
  let lng = 0;
  for (const [y, x] of ring) {
    lat += y;
    lng += x;
  }
  return [lat / ring.length, lng / ring.length];
}

function shapesFromObject(
  topology: JapanTopology,
  object: TopoObject,
  cache: CompactRing[],
  labels?: Record<string, [number, number]>,
): Record<string, BoundaryShape> {
  const out: Record<string, BoundaryShape> = {};
  for (const geom of object.geometries) {
    const id = geom.id;
    if (!id) continue;
    const rings = ringsFromArcs(topology, geom.arcs, cache);
    if (!rings.length) continue;
    out[id] = {
      rings,
      label: labels?.[id] ?? centroid(rings),
      bbox: bboxOf(rings),
    };
  }
  return out;
}

export function decodeJapanTopology(topology: JapanTopology): {
  regions: Record<string, BoundaryShape>;
  prefectures: Record<string, BoundaryShape>;
  municipalities: Record<string, BoundaryShape>;
} {
  const cache: CompactRing[] = [];
  const prefectures = shapesFromObject(topology, topology.objects.prefectures, cache);
  for (const pref of JAPAN_PREFECTURES) {
    const shape = prefectures[pref.code];
    if (shape) shape.label = [pref.latitude, pref.longitude];
  }
  return {
    regions: shapesFromObject(topology, topology.objects.regions, cache),
    prefectures,
    municipalities: shapesFromObject(topology, topology.objects.municipalities, cache),
  };
}

let loaded = false;
let munisLoaded = false;
let inflight: Promise<void> | null = null;
let cachedTopo: JapanTopology | null = null;
let arcCache: CompactRing[] = [];

export function japanTopologyLoaded(): boolean {
  return loaded;
}

export function japanMunicipalitiesLoaded(): boolean {
  return munisLoaded;
}

export function resetJapanTopologyForTests(): void {
  loaded = false;
  munisLoaded = false;
  inflight = null;
  cachedTopo = null;
  arcCache = [];
}

function topologyFromModule(mod: unknown): JapanTopology {
  if (mod && typeof mod === "object" && "default" in mod) {
    const inner = (mod as { default: unknown }).default;
    if (inner && typeof inner === "object") return inner as JapanTopology;
  }
  return mod as JapanTopology;
}

const DASHBOARD_TOPO_URLS = [
  "/dashboard/japan.topo.json",
  "/dashboard/assets/japan.topo.json",
] as const;

function preloadDashboardTopology(): void {
  if (typeof document === "undefined") return;
  if (document.getElementById("cr-japan-topo-preload")) return;
  const link = document.createElement("link");
  link.id = "cr-japan-topo-preload";
  link.rel = "preload";
  link.as = "fetch";
  link.href = DASHBOARD_TOPO_URLS[0];
  link.crossOrigin = "anonymous";
  document.head.appendChild(link);
}

async function readBundledTopology(): Promise<JapanTopology> {
  const mod = await import("./japan.topo.generated.json");
  return topologyFromModule(mod);
}

async function readTopology(): Promise<JapanTopology> {
  if (typeof window !== "undefined" && window.location?.pathname.startsWith("/dashboard")) {
    preloadDashboardTopology();
    for (const url of DASHBOARD_TOPO_URLS) {
      try {
        const res = await fetch(url, { cache: "force-cache" });
        if (res.ok) return (await res.json()) as JapanTopology;
      } catch {
        // Try the next URL, then the bundled copy.
      }
    }
  }
  return readBundledTopology();
}

function hydratePrefectureLayer(topo: JapanTopology): void {
  if (loaded) return;
  const prefectures = shapesFromObject(topo, topo.objects.prefectures, arcCache);
  for (const pref of JAPAN_PREFECTURES) {
    const shape = prefectures[pref.code];
    if (shape) shape.label = [pref.latitude, pref.longitude];
  }
  hydrateRegions(shapesFromObject(topo, topo.objects.regions, arcCache));
  hydratePrefectures(prefectures);
  loaded = true;
}

function hydrateMunicipalityLayer(topo: JapanTopology): void {
  if (munisLoaded) return;
  hydrateMunicipalities(shapesFromObject(topo, topo.objects.municipalities, arcCache));
  munisLoaded = true;
}

/**
 * Decode the compact Japan mesh. National first-paint only needs the 8
 * bundled macro fills; pass `{ municipalities: false }` to skip the 1,897
 * municipality polygons until street / municipality heat.
 */
export async function loadJapanTopology(options?: { municipalities?: boolean }): Promise<void> {
  const wantMunis = options?.municipalities !== false;
  if (loaded && (!wantMunis || munisLoaded)) return;
  if (inflight) {
    await inflight;
    if (loaded && (!wantMunis || munisLoaded)) return;
  }
  inflight = (async () => {
    const topo = cachedTopo ?? (await readTopology());
    cachedTopo = topo;
    hydratePrefectureLayer(topo);
    if (wantMunis) hydrateMunicipalityLayer(topo);
  })()
    .catch((err) => {
      inflight = null;
      throw err;
    })
    .then(() => {
      inflight = null;
    });
  return inflight;
}
