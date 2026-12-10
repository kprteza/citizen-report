import type { MapMarker, MapRegionView } from "../components/map/types";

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

/** Below this latitude span (~450m), skip clustering so individual street pins separate. */
const MIN_CLUSTER_LAT_DELTA = 0.004;

/** Grid cell size as a fraction of the current viewport span (~11% ≈ 38–44px). */
const GRID_FRACTION = 0.11;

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

function clusterColor(members: MapMarker[]): string {
  const counts = new Map<string, number>();
  for (const m of members) {
    counts.set(m.color, (counts.get(m.color) ?? 0) + 1);
  }
  if (counts.size === 1) return members[0]!.color;
  let topColor = "#2563eb";
  let topCount = 0;
  for (const [color, count] of counts) {
    if (count > topCount) {
      topCount = count;
      topColor = color;
    }
  }
  return topColor;
}

/**
 * Lightweight screen-grid marker clustering. Merges nearby markers at street/city
 * zoom and separates them smoothly as the user zooms in or taps a cluster bubble.
 */
export function clusterMarkers(
  markers: MapMarker[],
  view: MapRegionView,
): ClusteredMapItem[] {
  if (markers.length <= 1 || view.latitudeDelta <= MIN_CLUSTER_LAT_DELTA) {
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
      color: clusterColor(members),
      expansionView: expansionViewFor(members),
    });
  }
  return items;
}
