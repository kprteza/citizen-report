import type { GeoPoint } from "../../domain/geo.js";

type Fetcher = (url: string) => Promise<Response>;

/**
 * Fetches a driving route between two points via OSRM (public demo server).
 * Falls back to [from, to] if routing fails.
 */
export async function roadRouteBetween(
  from: GeoPoint,
  to: GeoPoint,
  fetcher: Fetcher = fetch,
): Promise<GeoPoint[]> {
  const url =
    `https://router.project-osrm.org/route/v1/driving/` +
    `${from.longitude},${from.latitude};${to.longitude},${to.latitude}` +
    `?overview=full&geometries=geojson`;
  try {
    const res = await fetcher(url);
    if (!res.ok) return [from, to];
    const body = (await res.json()) as {
      routes?: { geometry?: { coordinates?: [number, number][] } }[];
    };
    const coords = body.routes?.[0]?.geometry?.coordinates;
    if (!coords?.length) return [from, to];
    return coords.map(([lng, lat]) => ({ latitude: lat, longitude: lng }));
  } catch {
    return [from, to];
  }
}
