import type { MapRegionView } from "../components/map/types";
import type { HeatCellLayer } from "./mapDensity";
import { JAPAN_PREFECTURES } from "../regions/catalog";
import { getCity } from "../regions/cities";
import { macroRegionForPrefecture } from "../regions/macroRegions";
import { municipalityCodeForPoint, prefectureCodeForPoint } from "../regions/boundaries";

export type MapZoomTier = HeatCellLayer | "pins";

const MACRO_LABELS: Record<string, { en: string; ja: string }> = {
  hokkaido: { en: "Hokkaidō", ja: "北海道" },
  tohoku: { en: "Tōhoku", ja: "東北" },
  kanto: { en: "Kantō", ja: "関東" },
  chubu: { en: "Chūbu", ja: "中部" },
  kansai: { en: "Kansai", ja: "関西" },
  chugoku: { en: "Chūgoku", ja: "中国" },
  shikoku: { en: "Shikoku", ja: "四国" },
  kyushu: { en: "Kyūshū", ja: "九州" },
  okinawa: { en: "Okinawa", ja: "沖縄" },
};

/**
 * Builds a concise geographic breadcrumb for the current map viewport center and
 * zoom tier, e.g. `Japan` -> `Japan › Kantō` -> `Kantō › Tōkyō` -> `Tōkyō › Ōme`.
 */
export function mapBreadcrumbParts(
  view: MapRegionView,
  tier: MapZoomTier,
  locale: string,
): string[] {
  const isJa = locale === "ja";
  const japan = isJa ? "日本" : "Japan";
  if (tier === "macro") return [japan];

  const center = { latitude: view.latitude, longitude: view.longitude };
  const prefCode = prefectureCodeForPoint(center);
  const pref = prefCode ? JAPAN_PREFECTURES.find((p) => p.code === prefCode) : undefined;
  const macro = prefCode ? macroRegionForPrefecture(prefCode) : undefined;
  const macroName = macro
    ? (isJa ? MACRO_LABELS[macro.code]?.ja : MACRO_LABELS[macro.code]?.en)
    : undefined;
  const prefName = pref ? (isJa ? pref.nameJa : pref.name) : undefined;

  if (tier === "prefecture") {
    return macroName ? [japan, macroName] : [japan];
  }

  if (tier === "municipality") {
    if (macroName && prefName && macroName !== prefName) return [macroName, prefName];
    if (prefName) return [japan, prefName];
    return [japan];
  }

  // Pin mode: prefecture › municipality
  const cityCode = municipalityCodeForPoint(center);
  const city = cityCode ? getCity(cityCode) : undefined;
  const cityName = city ? (isJa ? city.nameJa : city.name) : undefined;
  if (prefName && cityName) return [prefName, cityName];
  if (prefName) return [prefName];
  return [japan];
}

/** Municipality (and prefecture) under a pin, or empty when geometry is not loaded. */
export function pinDetailLocationLabel(
  point: { latitude: number; longitude: number },
  locale: string,
): string {
  const isJa = locale === "ja";
  const prefCode = prefectureCodeForPoint(point);
  const pref = prefCode ? JAPAN_PREFECTURES.find((p) => p.code === prefCode) : undefined;
  const cityCode = municipalityCodeForPoint(point);
  const city = cityCode ? getCity(cityCode) : undefined;
  const cityName = city ? (isJa ? city.nameJa : city.name) : undefined;
  const prefName = pref ? (isJa ? pref.nameJa : pref.name) : undefined;
  if (cityName && prefName) return isJa ? `${cityName}、${prefName}` : `${cityName}, ${prefName}`;
  return cityName ?? prefName ?? "";
}

/** True when the user has panned or zoomed noticeably away from their scope anchor. */
export function hasPannedFromScope(current: MapRegionView, anchor: MapRegionView): boolean {
  const latDiff = Math.abs(current.latitude - anchor.latitude);
  const lngDiff = Math.abs(current.longitude - anchor.longitude);
  const latThreshold = Math.max(anchor.latitudeDelta * 0.25, 0.03);
  const lngThreshold = Math.max(anchor.longitudeDelta * 0.25, 0.03);
  if (latDiff > latThreshold || lngDiff > lngThreshold) return true;
  const zoomRatio = current.latitudeDelta / Math.max(anchor.latitudeDelta, 0.001);
  return zoomRatio < 0.65 || zoomRatio > 1.45;
}
