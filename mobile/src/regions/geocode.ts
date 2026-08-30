import * as Location from "expo-location";
import { formatCityRegionName, nearestCity } from "./cities";
import { JAPAN_PREFECTURES, type Prefecture } from "./catalog";
import { distanceMeters } from "../domain/geo";

function pickAddressField(
  address: Record<string, string> | undefined,
  keys: string[],
): string | null {
  if (!address) return null;
  for (const key of keys) {
    const value = address[key]?.trim();
    if (value) return value;
  }
  return null;
}

function findPrefectureByLabel(label: string): Prefecture | undefined {
  const normalized = label.trim();
  return JAPAN_PREFECTURES.find(
    (p) =>
      normalized.includes(p.nameJa) ||
      p.nameJa.includes(normalized) ||
      normalized.toLowerCase().includes(p.name.toLowerCase()),
  );
}

function prefectureLabel(prefecture: Prefecture, locale: string): string {
  return locale === "ja" ? prefecture.nameJa : prefecture.name;
}

function labelFromExpoPlace(
  place: Location.LocationGeocodedAddress,
  locale: string,
): string | null {
  const municipality =
    place.district ||
    place.name ||
    place.subregion ||
    place.street ||
    place.city ||
    null;
  const prefectureRaw = place.region || place.city || place.subregion || null;
  const prefecture = prefectureRaw ? findPrefectureByLabel(prefectureRaw) : undefined;

  if (locale === "en" && prefecture) {
    const prefEn = prefectureLabel(prefecture, "en");
    if (municipality && municipality !== prefectureRaw) {
      return `${municipality}, ${prefEn}`;
    }
    return prefEn;
  }

  if (municipality && prefectureRaw && municipality !== prefectureRaw) {
    return locale === "ja"
      ? `${municipality}（${prefectureRaw}）`
      : `${municipality}, ${prefectureRaw}`;
  }
  if (municipality) return municipality;
  if (prefectureRaw) return prefecture ? prefectureLabel(prefecture, locale) : prefectureRaw;
  if (place.country) return place.country;
  return null;
}

/** OpenStreetMap reverse geocode — works when Expo returns empty on Android. */
async function nominatimLabel(
  coordinate: { latitude: number; longitude: number },
  locale: string,
): Promise<string | null> {
  const { latitude, longitude } = coordinate;
  const url =
    `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}` +
    `&lon=${longitude}&zoom=12&addressdetails=1`;
  const res = await fetch(url, {
    headers: {
      "User-Agent": "CitizenReportJapan/1.0 (mobile-app)",
      "Accept-Language": locale === "ja" ? "ja" : "en",
    },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as {
    address?: Record<string, string>;
    display_name?: string;
  };
  const municipality = pickAddressField(data.address, [
    "city",
    "town",
    "village",
    "municipality",
    "suburb",
    "neighbourhood",
    "quarter",
    "hamlet",
  ]);
  const prefectureRaw = pickAddressField(data.address, [
    "province",
    "state",
    "region",
    "county",
  ]);
  const prefecture = prefectureRaw ? findPrefectureByLabel(prefectureRaw) : undefined;

  if (locale === "en" && prefecture) {
    const prefEn = prefectureLabel(prefecture, "en");
    if (municipality) return `${municipality}, ${prefEn}`;
    return prefEn;
  }

  if (municipality && prefectureRaw && municipality !== prefectureRaw) {
    return locale === "ja"
      ? `${municipality}（${prefectureRaw}）`
      : `${municipality}, ${prefectureRaw}`;
  }
  if (municipality) return municipality;
  if (prefecture) return prefectureLabel(prefecture, locale);
  if (data.display_name) {
    const first = data.display_name.split(",")[0]?.trim();
    if (first) return first;
  }
  return null;
}

export function nearestPrefecture(coordinate: {
  latitude: number;
  longitude: number;
}): Prefecture {
  let best = JAPAN_PREFECTURES[0]!;
  let bestDistance = Infinity;
  for (const prefecture of JAPAN_PREFECTURES) {
    const d = distanceMeters(coordinate, prefecture);
    if (d < bestDistance) {
      bestDistance = d;
      best = prefecture;
    }
  }
  return best;
}

function catalogCityLabel(
  coordinate: { latitude: number; longitude: number },
  locale: string,
): string | null {
  const match = nearestCity(coordinate);
  if (!match) return null;
  return formatCityRegionName(match, locale);
}

function prefectureFallbackLabel(
  coordinate: { latitude: number; longitude: number },
  locale: string,
): string {
  const prefecture = nearestPrefecture(coordinate);
  return prefectureLabel(prefecture, locale);
}

/** Build a human-readable label from reverse-geocoded GPS coordinates (Japan-aware). */
export async function formatGpsRegionName(
  coordinate: { latitude: number; longitude: number },
  locale: string,
): Promise<string> {
  const catalogLabel = catalogCityLabel(coordinate, locale);
  if (catalogLabel) return catalogLabel;

  try {
    const nominatim = await nominatimLabel(coordinate, locale);
    if (nominatim) return nominatim;
  } catch {
    // try expo below
  }

  try {
    const places = await Location.reverseGeocodeAsync(coordinate);
    for (const place of places) {
      const label = labelFromExpoPlace(place, locale);
      if (label) return label;
    }
  } catch {
    // fall through
  }

  return prefectureFallbackLabel(coordinate, locale);
}
