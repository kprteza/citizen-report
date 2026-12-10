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

/** Expands a viewport bbox by `factor` (e.g. 1.6) so small pans reuse cached data. */
export function paddedBboxOfView(view: MapRegionView, factor = 1.6): Bbox {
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
