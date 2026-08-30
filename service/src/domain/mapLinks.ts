import type { GeoPoint } from "./geo.js";

/** Google Maps link for a single point (works on web and mobile). */
export function googleMapsPoint(point: GeoPoint): string {
  const lat = point.latitude.toFixed(5);
  const lng = point.longitude.toFixed(5);
  return `https://www.google.com/maps?q=${lat},${lng}`;
}

/** Google Maps directions link between two points. */
export function googleMapsRoute(from: GeoPoint, to: GeoPoint): string {
  const a = `${from.latitude.toFixed(5)},${from.longitude.toFixed(5)}`;
  const b = `${to.latitude.toFixed(5)},${to.longitude.toFixed(5)}`;
  return `https://www.google.com/maps/dir/${a}/${b}`;
}
