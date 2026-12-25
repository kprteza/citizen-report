import { PIN_DOT_RADIUS } from "./basemap";
import { dotsToGeoJSON, type GeoJsonFC } from "./maplibreGeo";

/**
 * Overlay dots at municipality zoom are the real report coordinates.
 * MapLibre clusters this GeoJSON in the GPU (`cluster: true` on `cr-dots`).
 */
export function reportDotsFromMarkers(
  markers: Array<{ id: string; latitude: number; longitude: number }>,
): GeoJsonFC {
  return dotsToGeoJSON(
    markers.map((marker) => ({
      id: marker.id,
      latitude: marker.latitude,
      longitude: marker.longitude,
      radius: PIN_DOT_RADIUS,
      kind: "pin" as const,
    })),
  );
}
