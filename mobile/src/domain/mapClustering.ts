import type { MapMarker, MapRegionView } from "../components/map/types";
import {
  CLUSTER_DOT_COLOR,
  PIN_DOT_FILL_OPACITY,
  STREET_CLUSTER_LAT_DELTA,
  STREET_CLUSTER_LNG_DELTA,
} from "../../../packages/map/src/basemap";

export {
  CLUSTER_DOT_COLOR,
  clusterDotRadius,
  leafletZoomFromView,
  PIN_DOT_FILL_OPACITY,
  PIN_DOT_RADIUS,
  PIN_DOT_SELECTED_RADIUS,
  pinDotRadiusForZoom,
  selectedPinDotRadius,
  STREET_CLUSTER_LAT_DELTA,
  STREET_CLUSTER_LNG_DELTA,
} from "../../../packages/map/src/basemap";

/**
 * Overlay dots (clusters and lone reports) at municipality zoom share one fill.
 * Street-level category icons keep the issue color.
 */
export function overlayDotFillColor(streetIcons: boolean, markerColor: string): string {
  return streetIcons ? markerColor : CLUSTER_DOT_COLOR;
}

export function overlayDotFillOpacity(streetIcons: boolean, selected: boolean): number {
  if (streetIcons) return selected ? 0.9 : PIN_DOT_FILL_OPACITY;
  return PIN_DOT_FILL_OPACITY;
}

export function streetViewAround(latitude: number, longitude: number): MapRegionView {
  return {
    latitude,
    longitude,
    latitudeDelta: STREET_CLUSTER_LAT_DELTA,
    longitudeDelta: STREET_CLUSTER_LNG_DELTA,
  };
}

export interface MarkerCluster {
  kind: "cluster";
  id: string;
  latitude: number;
  longitude: number;
  count: number;
  color: string;
  expansionView: MapRegionView;
}

export interface SinglePinItem {
  kind: "pin";
  marker: MapMarker;
}

export type ClusteredMapItem = MarkerCluster | SinglePinItem;

/** At or below street-block span, never cluster — All-time extras must not swallow nearby icons. */
const MIN_CLUSTER_LAT_DELTA = 0.006;

/** Grid cell size as a fraction of the current viewport span (~9% ≈ 32–40px). */
const GRID_FRACTION = 0.09;

function expansionViewFor(members: MapMarker[]): MapRegionView {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const m of members) {
    if (m.latitude < minLat) minLat = m.latitude;
    if (m.latitude > maxLat) maxLat = m.latitude;
    if (m.longitude < minLng) minLng = m.longitude;
    if (m.longitude > maxLng) maxLng = m.longitude;
  }
  const latSpan = Math.max((maxLat - minLat) * 1.7, 0.005);
  const lngSpan = Math.max((maxLng - minLng) * 1.7, 0.005);
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
    latitudeDelta: latSpan,
    longitudeDelta: lngSpan,
  };
}

/**
 * Lightweight screen-grid marker clustering. Nearby reports converge into one
 * greyish-purple dot and split back into exact pins as the camera zooms in.
 */
export function clusterMarkers(
  markers: MapMarker[],
  view: MapRegionView,
  options?: { cluster?: boolean },
): ClusteredMapItem[] {
  if (
    options?.cluster === false ||
    markers.length <= 1 ||
    view.latitudeDelta <= MIN_CLUSTER_LAT_DELTA
  ) {
    return markers.map((marker) => ({ kind: "pin", marker }));
  }

  const latStep = Math.max(view.latitudeDelta * GRID_FRACTION, 0.0005);
  const lngStep = Math.max(view.longitudeDelta * GRID_FRACTION, 0.0005);
  const buckets = new Map<string, MapMarker[]>();

  for (const m of markers) {
    const gx = Math.floor(m.longitude / lngStep);
    const gy = Math.floor(m.latitude / latStep);
    const key = `${gx}:${gy}`;
    const list = buckets.get(key);
    if (list) list.push(m);
    else buckets.set(key, [m]);
  }

  const items: ClusteredMapItem[] = [];
  for (const [key, members] of buckets) {
    if (members.length === 1) {
      items.push({ kind: "pin", marker: members[0]! });
      continue;
    }
    let latSum = 0;
    let lngSum = 0;
    for (const m of members) {
      latSum += m.latitude;
      lngSum += m.longitude;
    }
    items.push({
      kind: "cluster",
      id: `cluster-${key}-${members.length}`,
      latitude: latSum / members.length,
      longitude: lngSum / members.length,
      count: members.length,
      color: CLUSTER_DOT_COLOR,
      expansionView: expansionViewFor(members),
    });
  }
  return items;
}
