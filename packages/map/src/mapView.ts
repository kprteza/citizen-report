export interface MapRegionView {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
}

/**
 * True when two cameras share a zoom. Longitude span is stable under pan
 * (Web Mercator); latitude span is not. ~3% slack covers rounding.
 */
export function sameMapZoom(a: MapRegionView, b: MapRegionView, slack = 0.03): boolean {
  const ra = Math.max(a.longitudeDelta, 1e-9);
  const rb = Math.max(b.longitudeDelta, 1e-9);
  const ratio = ra > rb ? ra / rb : rb / ra;
  return ratio <= 1 + slack;
}
