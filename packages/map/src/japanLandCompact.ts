import { japanLandFillRings } from "./regions/boundaries/prefectureDisplay";
import type { MapCoordinate } from "./regions/boundaries/types";

/** ~700 m — enough for the national Japan mask, tiny enough to embed in the WebView shell. */
export const JAPAN_LAND_SIMPLIFY_DEG = 0.006;
export const JAPAN_LAND_QUANT = 10_000;

export type JapanLandCompact = {
  s: number;
  r: number[][];
};

function perpDist(p: MapCoordinate, a: MapCoordinate, b: MapCoordinate): number {
  const dx = b.longitude - a.longitude;
  const dy = b.latitude - a.latitude;
  if (dx === 0 && dy === 0) {
    return Math.hypot(p.longitude - a.longitude, p.latitude - a.latitude);
  }
  const t = Math.max(
    0,
    Math.min(
      1,
      ((p.longitude - a.longitude) * dx + (p.latitude - a.latitude) * dy) / (dx * dx + dy * dy),
    ),
  );
  return Math.hypot(p.longitude - (a.longitude + t * dx), p.latitude - (a.latitude + t * dy));
}

function simplifyOpen(points: MapCoordinate[], epsilon: number): MapCoordinate[] {
  if (points.length <= 2) return points.slice();
  let maxDist = -1;
  let index = 0;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  for (let i = 1; i < points.length - 1; i++) {
    const d = perpDist(points[i]!, first, last);
    if (d > maxDist) {
      maxDist = d;
      index = i;
    }
  }
  if (maxDist > epsilon) {
    const left = simplifyOpen(points.slice(0, index + 1), epsilon);
    const right = simplifyOpen(points.slice(index), epsilon);
    return left.slice(0, -1).concat(right);
  }
  return [first, last];
}

export function simplifyRing(ring: MapCoordinate[], epsilon = JAPAN_LAND_SIMPLIFY_DEG): MapCoordinate[] {
  if (ring.length < 4) return ring.slice();
  const closed =
    ring[0] &&
    ring[ring.length - 1] &&
    ring[0].latitude === ring[ring.length - 1]!.latitude &&
    ring[0].longitude === ring[ring.length - 1]!.longitude;
  const open = closed ? ring.slice(0, -1) : ring.slice();
  const simplified = simplifyOpen(open, epsilon);
  if (simplified.length < 3) return ring.slice(0, 3);
  const first = simplified[0]!;
  simplified.push({ latitude: first.latitude, longitude: first.longitude });
  return simplified;
}

function encodeRing(ring: MapCoordinate[], scale: number): number[] {
  const out: number[] = [];
  let prevLng = 0;
  let prevLat = 0;
  const last = ring.length - 1;
  const skipClose =
    ring.length > 1 &&
    ring[0]!.latitude === ring[last]!.latitude &&
    ring[0]!.longitude === ring[last]!.longitude;
  const end = skipClose ? last : ring.length;
  for (let i = 0; i < end; i++) {
    const qLng = Math.round(ring[i]!.longitude * scale);
    const qLat = Math.round(ring[i]!.latitude * scale);
    out.push(qLng - prevLng, qLat - prevLat);
    prevLng = qLng;
    prevLat = qLat;
  }
  return out;
}

export function encodeJapanLandCompact(
  rings: MapCoordinate[][] = japanLandFillRings(),
  epsilon = JAPAN_LAND_SIMPLIFY_DEG,
  scale = JAPAN_LAND_QUANT,
): JapanLandCompact {
  return {
    s: scale,
    r: rings
      .filter((ring) => ring.length >= 3)
      .map((ring) => encodeRing(simplifyRing(ring, epsilon), scale))
      .filter((ring) => ring.length >= 6),
  };
}

export function decodeJapanLandCompact(pack: JapanLandCompact): [number, number][][] {
  const scale = pack.s || JAPAN_LAND_QUANT;
  return pack.r.map((deltas) => {
    const ring: [number, number][] = [];
    let lng = 0;
    let lat = 0;
    for (let i = 0; i + 1 < deltas.length; i += 2) {
      lng += deltas[i]!;
      lat += deltas[i + 1]!;
      ring.push([lng / scale, lat / scale]);
    }
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first && last && (first[0] !== last[0] || first[1] !== last[1])) {
      ring.push([first[0], first[1]]);
    }
    return ring;
  });
}

/** JS decoder + payload for the Expo WebView bootstrap (no 1.2 MB GeoJSON inject). */
export function japanLandCompactSource(): string {
  const json = JSON.stringify(encodeJapanLandCompact());
  return `window.__CR_LAND_PACK=${json};
function crDecodeLand(pack) {
  pack = pack || window.__CR_LAND_PACK;
  var scale = pack.s || 10000;
  var polys = [];
  for (var r = 0; r < pack.r.length; r++) {
    var d = pack.r[r], ring = [], lng = 0, lat = 0;
    for (var i = 0; i + 1 < d.length; i += 2) {
      lng += d[i]; lat += d[i + 1];
      ring.push([lng / scale, lat / scale]);
    }
    if (!ring.length) continue;
    var a = ring[0], b = ring[ring.length - 1];
    if (a[0] !== b[0] || a[1] !== b[1]) ring.push([a[0], a[1]]);
    if (ring.length >= 4) polys.push([ring]);
  }
  return {
    type: "FeatureCollection",
    features: [{ type: "Feature", properties: {}, geometry: { type: "MultiPolygon", coordinates: polys } }]
  };
}`;
}
