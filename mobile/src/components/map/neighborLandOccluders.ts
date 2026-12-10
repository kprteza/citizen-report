import type { MapCoordinate } from "./japanMapLimits";

function boxRing(
  minLat: number,
  minLng: number,
  maxLat: number,
  maxLng: number,
): MapCoordinate[] {
  return [
    { latitude: minLat, longitude: minLng },
    { latitude: minLat, longitude: maxLng },
    { latitude: maxLat, longitude: maxLng },
    { latitude: maxLat, longitude: minLng },
  ];
}

/**
 * Rough masks for foreign land inside the Japan camera frame.
 * The padded bbox hole still shows Google basemap — these sit on top (native only).
 */
export function neighborLandOccluderRings(): MapCoordinate[][] {
  return [
    boxRing(33.05, 124.35, 35.55, 127.85),
    boxRing(35.55, 124.35, 38.95, 129.05),
    boxRing(21.75, 119.75, 25.35, 122.15),
    boxRing(31.5, 118.0, 37.0, 121.55),
    boxRing(42.25, 130.25, 44.75, 133.65),
    boxRing(46.05, 141.35, 48.15, 145.85),
  ];
}