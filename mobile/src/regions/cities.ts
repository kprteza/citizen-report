import { distanceMeters } from "../domain/geo";
import { JAPAN_PREFECTURES } from "./catalog";
import municipalities from "./municipalities.generated.json";

/**
 * Municipalities from official open data (localgovjp / GSI coordinates).
 * Regenerate: npm run build:municipalities
 * @see mobile/scripts/build-municipalities.mjs
 */

export interface City {
  /** National local government code (lgcode). */
  code: string;
  prefectureCode: string;
  name: string;
  nameJa: string;
  latitude: number;
  longitude: number;
}

export const JAPAN_CITIES: City[] = municipalities.map((m) => ({
  code: m.lgCode,
  prefectureCode: m.prefectureCode,
  name: m.name,
  nameJa: m.nameJa,
  latitude: m.latitude,
  longitude: m.longitude,
}));

const byPrefecture = new Map<string, City[]>();
for (const city of JAPAN_CITIES) {
  const list = byPrefecture.get(city.prefectureCode) ?? [];
  list.push(city);
  byPrefecture.set(city.prefectureCode, list);
}

export function getPrefecture(code: string) {
  return JAPAN_PREFECTURES.find((p) => p.code === code);
}

export function citiesForPrefecture(prefectureCode: string): City[] {
  return byPrefecture.get(prefectureCode) ?? [];
}

export function getCity(code: string): City | undefined {
  return JAPAN_CITIES.find((c) => c.code === code);
}

export function cityLabel(c: City, locale: string): string {
  return locale === "ja" ? c.nameJa : c.name;
}

/** Closest municipality in Japan (for heat binning and catalog lookup). */
export function nearestMunicipality(coordinate: {
  latitude: number;
  longitude: number;
}): City {
  let best = JAPAN_CITIES[0]!;
  let bestDistance = Infinity;
  for (const c of JAPAN_CITIES) {
    const d = distanceMeters(coordinate, c);
    if (d < bestDistance) {
      bestDistance = d;
      best = c;
    }
  }
  return best;
}

/** Closest municipality within maxDistanceM (default 35 km). */
export function nearestCity(
  coordinate: { latitude: number; longitude: number },
  maxDistanceM = 35_000,
): City | undefined {
  let best: City | undefined;
  let bestDistance = Infinity;
  for (const c of JAPAN_CITIES) {
    const d = distanceMeters(coordinate, c);
    if (d < bestDistance) {
      bestDistance = d;
      best = c;
    }
  }
  if (!best || bestDistance > maxDistanceM) return undefined;
  return best;
}

export function formatCityRegionName(c: City, locale: string): string {
  const pref = getPrefecture(c.prefectureCode);
  if (!pref) return cityLabel(c, locale);
  const cityName = cityLabel(c, locale);
  const prefName = locale === "ja" ? pref.nameJa : pref.name;
  return locale === "ja" ? `${cityName}（${prefName}）` : `${cityName}, ${prefName}`;
}

/** Display name for a saved region in the active app locale. */
export function savedRegionLabel(
  region: { name: string; latitude: number; longitude: number; cityCode?: string; prefectureCode?: string },
  locale: string,
): string {
  if (region.cityCode) {
    const city = getCity(region.cityCode);
    if (city) return formatCityRegionName(city, locale);
  }
  if (region.prefectureCode) {
    const pref = getPrefecture(region.prefectureCode);
    if (pref) return locale === "ja" ? pref.nameJa : pref.name;
  }
  const nearest = nearestCity({ latitude: region.latitude, longitude: region.longitude });
  if (nearest) return formatCityRegionName(nearest, locale);
  return region.name;
}

export const MUNICIPALITY_COUNT = JAPAN_CITIES.length;
