import type { MapRegionView } from "./types";

/** Logs map diagnostics to the Metro terminal when running `npm start`. */
export function mapLog(message: string, data?: Record<string, unknown>): void {
  if (!__DEV__) return;
  if (data) {
    console.log(`[citizen-map] ${message}`, data);
  } else {
    console.log(`[citizen-map] ${message}`);
  }
}

export function formatView(view: MapRegionView): Record<string, string> {
  const minLat = view.latitude - view.latitudeDelta / 2;
  const maxLat = view.latitude + view.latitudeDelta / 2;
  const minLng = view.longitude - view.longitudeDelta / 2;
  const maxLng = view.longitude + view.longitudeDelta / 2;
  return {
    center: `${view.latitude.toFixed(5)},${view.longitude.toFixed(5)}`,
    delta: `${view.latitudeDelta.toFixed(4)}×${view.longitudeDelta.toFixed(4)}`,
    bbox: `${minLat.toFixed(4)},${minLng.toFixed(4)} → ${maxLat.toFixed(4)},${maxLng.toFixed(4)}`,
  };
}
