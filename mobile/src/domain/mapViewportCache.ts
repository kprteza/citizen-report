import type { MapRegionView } from "../components/map/types";

export type Bbox = [number, number, number, number]; // [minLng, minLat, maxLng, maxLat]

export function bboxOfView(view: MapRegionView): Bbox {
  return [
    view.longitude - view.longitudeDelta / 2,
    view.latitude - view.latitudeDelta / 2,
    view.longitude + view.longitudeDelta / 2,
    view.latitude + view.latitudeDelta / 2,
  ];
}

/** 2× width × 2× height = 4× viewport area, centered on the current view. */
export const PIN_FETCH_PAD = 2;
/** Match the HTTP max so All-time never truncates a viewport that 30 days fits in. */
export const PIN_FETCH_LIMIT = 5000;
/** Prefetch the next 4× box when the view reaches this fraction of the cached edge. */
export const PIN_FETCH_EDGE = 0.2;

/** Expands a viewport bbox by `factor` (e.g. 2) so pans reuse cached data. */
export function paddedBboxOfView(view: MapRegionView, factor = PIN_FETCH_PAD): Bbox {
  const halfLat = (view.latitudeDelta * factor) / 2;
  const halfLng = (view.longitudeDelta * factor) / 2;
  return [
    Math.max(-180, view.longitude - halfLng),
    Math.max(-90, view.latitude - halfLat),
    Math.min(180, view.longitude + halfLng),
    Math.min(90, view.latitude + halfLat),
  ];
}

/** True when `outer` completely covers `inner`. */
export function bboxContains(outer: Bbox, inner: Bbox): boolean {
  return (
    outer[0] <= inner[0] &&
    outer[1] <= inner[1] &&
    outer[2] >= inner[2] &&
    outer[3] >= inner[3]
  );
}

/** Keep already-painted dots when a background 4× prefetch returns. */
export function mergePinReports<T extends { id: string }>(prev: T[], next: T[]): T[] {
  if (prev.length === 0) return next;
  const ids = new Set(next.map((item) => item.id));
  const extra = prev.filter((item) => !ids.has(item.id));
  return extra.length ? next.concat(extra) : next;
}

/** Reports whose coordinates fall inside `bbox` (inclusive). */
export function reportsInBbox<T extends { latitude: number; longitude: number }>(
  all: T[],
  bbox: Bbox,
): T[] {
  return all.filter(
    (item) =>
      item.longitude >= bbox[0] &&
      item.latitude >= bbox[1] &&
      item.longitude <= bbox[2] &&
      item.latitude <= bbox[3],
  );
}

/** 4× padded viewport so neighboring municipalities keep their real report dots. */
export function reportsInPaddedView<T extends { latitude: number; longitude: number }>(
  all: T[],
  view: MapRegionView,
  factor = PIN_FETCH_PAD,
): T[] {
  return reportsInBbox(all, paddedBboxOfView(view, factor));
}

/** True when `inner` sits inside `outer` but within `edge` of a cached side. */
export function bboxNearEdge(outer: Bbox, inner: Bbox, edge = PIN_FETCH_EDGE): boolean {
  if (!bboxContains(outer, inner)) return true;
  const lng = outer[2] - outer[0];
  const lat = outer[3] - outer[1];
  const inset: Bbox = [
    outer[0] + lng * edge,
    outer[1] + lat * edge,
    outer[2] - lng * edge,
    outer[3] - lat * edge,
  ];
  return !bboxContains(inset, inner);
}
