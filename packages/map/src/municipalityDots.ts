import { clusterDotRadius, STREET_CLUSTER_LAT_DELTA, STREET_CLUSTER_LNG_DELTA } from "./basemap";
import { getMunicipalityBoundary } from "./regions/boundaries";
import { getCity } from "./regions/cities";

export interface HeatDotCell {
  id: string;
  layer: string;
  count: number;
}

export interface MunicipalityHeatDot {
  id: string;
  latitude: number;
  longitude: number;
  radius: number;
  kind: "cluster";
  expansionLatitude: number;
  expansionLongitude: number;
  expansionLatitudeDelta: number;
  expansionLongitudeDelta: number;
}

function coordinateForMunicipality(id: string): { latitude: number; longitude: number } | null {
  const shape = getMunicipalityBoundary(id);
  if (shape?.label) {
    return { latitude: shape.label[0], longitude: shape.label[1] };
  }
  const city = getCity(id);
  if (!city) return null;
  return { latitude: city.latitude, longitude: city.longitude };
}

/**
 * One greyish-purple overlay dot per municipality with reports, anchored on the
 * municipality itself — never a neighboring city's cluster cell.
 */
export function municipalityDotsFromHeat(
  cells: HeatDotCell[],
  zoom: number,
): MunicipalityHeatDot[] {
  const dots: MunicipalityHeatDot[] = [];
  for (const cell of cells) {
    if (cell.layer !== "municipality" || !(cell.count > 0)) continue;
    const at = coordinateForMunicipality(cell.id);
    if (!at) continue;
    dots.push({
      id: `muni-dot-${cell.id}`,
      latitude: at.latitude,
      longitude: at.longitude,
      radius: clusterDotRadius(Math.max(1, cell.count), zoom),
      kind: "cluster",
      expansionLatitude: at.latitude,
      expansionLongitude: at.longitude,
      expansionLatitudeDelta: STREET_CLUSTER_LAT_DELTA,
      expansionLongitudeDelta: STREET_CLUSTER_LNG_DELTA,
    });
  }
  return dots;
}
