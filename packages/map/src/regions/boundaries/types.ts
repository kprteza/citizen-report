/** Compact boundary ring: [latitude, longitude] pairs (from build-boundaries.mjs). */
export type CompactRing = [number, number][];

/** [minLat, minLng, maxLat, maxLng] */
export type BoundaryBbox = [number, number, number, number];

export interface BoundaryShape {
  rings: CompactRing[];
  /** [latitude, longitude] label anchor. */
  label: [number, number];
  bbox: BoundaryBbox;
}

export interface MapCoordinate {
  latitude: number;
  longitude: number;
}

export function toMapRing(ring: CompactRing): MapCoordinate[] {
  return ring.map(([latitude, longitude]) => ({ latitude, longitude }));
}

export function shapeToCoordinates(shape: BoundaryShape): MapCoordinate[] {
  return shape.rings.flatMap((ring) => toMapRing(ring));
}
