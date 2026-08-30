import type { City } from "./cities";
import { citiesForPrefecture } from "./cities";

/**
 * Sub-areas within a prefecture (e.g. Tokyo wards/Tama vs Izu islands).
 * Based on Tokyo Metropolitan Government regional divisions.
 */

export interface PrefectureSubregion {
  code: string;
  prefectureCode: string;
}

/** Ōshima branch — Northern Izu Islands (北伊豆諸島). */
const TOKYO_NORTHERN_IZU_LGCODES = new Set(["133612", "133621", "133639", "133647"]);

/** Miyake + Hachijō branches — Southern Izu Islands (南伊豆諸島). */
const TOKYO_SOUTHERN_IZU_LGCODES = new Set(["133817", "133825", "134015", "134023"]);

/** Ogasawara branch — Ogasawara Islands (小笠原諸島). */
const TOKYO_OGASAWARA_LGCODES = new Set(["134210"]);

const TOKYO_SUBREGIONS: PrefectureSubregion[] = [
  { code: "tokyo-main", prefectureCode: "tokyo" },
  { code: "izu-north", prefectureCode: "tokyo" },
  { code: "izu-south", prefectureCode: "tokyo" },
  { code: "ogasawara", prefectureCode: "tokyo" },
];

const BY_PREFECTURE: Record<string, PrefectureSubregion[]> = {
  tokyo: TOKYO_SUBREGIONS,
};

export function hasPrefectureSubregions(prefectureCode: string): boolean {
  return (BY_PREFECTURE[prefectureCode]?.length ?? 0) > 0;
}

export function subregionsForPrefecture(prefectureCode: string): PrefectureSubregion[] {
  return BY_PREFECTURE[prefectureCode] ?? [];
}

export function citySubregionCode(city: City): string {
  if (city.prefectureCode !== "tokyo") return "main";
  if (TOKYO_NORTHERN_IZU_LGCODES.has(city.code)) return "izu-north";
  if (TOKYO_SOUTHERN_IZU_LGCODES.has(city.code)) return "izu-south";
  if (TOKYO_OGASAWARA_LGCODES.has(city.code)) return "ogasawara";
  return "tokyo-main";
}

export function citiesForSubregion(prefectureCode: string, subregionCode: string): City[] {
  return citiesForPrefecture(prefectureCode).filter(
    (city) => citySubregionCode(city) === subregionCode,
  );
}

export interface CitySubregionGroup {
  subregionCode: string;
  cities: City[];
}

/** Municipalities grouped by sub-area (e.g. Tokyo wards vs Izu islands), in display order. */
export function cityGroupsForPrefecture(prefectureCode: string): CitySubregionGroup[] {
  if (!hasPrefectureSubregions(prefectureCode)) {
    return [{ subregionCode: "main", cities: citiesForPrefecture(prefectureCode) }];
  }
  return subregionsForPrefecture(prefectureCode).map((subregion) => ({
    subregionCode: subregion.code,
    cities: citiesForSubregion(prefectureCode, subregion.code),
  }));
}
