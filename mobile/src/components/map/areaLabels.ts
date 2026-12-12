import {
  MACRO_HEAT_MIN_AREA_SQ_KM,
  PIN_MODE_ON_MAX_SQ_KM,
  PREFECTURE_HEAT_MIN_AREA_SQ_KM,
  viewportAreaSqKm,
  type HeatCellLayer,
} from "../../domain/mapDensity";
import type { MapRegionView } from "./types";
import {
  getMunicipalityBoundary,
  getPrefectureBoundary,
  macroLabelCoordinate,
  municipalityCodesInView,
} from "../../regions/boundaries";
import type { BoundaryBbox } from "../../regions/boundaries/types";
import { JAPAN_PREFECTURES } from "../../regions/catalog";
import { getCity } from "../../regions/cities";
import { MACRO_REGIONS } from "../../regions/macroRegions";

export interface AreaLabel {
  id: string;
  text: string;
  latitude: number;
  longitude: number;
  /** 0–1. Lower at the wide end of a tier, solid as you zoom in. */
  opacity: number;
  fontSize: number;
}

const MACRO_LABELS: Record<string, { en: string; ja: string }> = {
  hokkaido: { en: "Hokkaido", ja: "北海道" },
  tohoku: { en: "Tohoku", ja: "東北" },
  kanto: { en: "Kanto", ja: "関東" },
  chubu: { en: "Chubu", ja: "中部" },
  kansai: { en: "Kansai", ja: "関西" },
  chugoku: { en: "Chugoku", ja: "中国" },
  shikoku: { en: "Shikoku", ja: "四国" },
  kyushu: { en: "Kyushu", ja: "九州" },
  okinawa: { en: "Okinawa", ja: "沖縄" },
};

/** Larger regions win when names would overlap. */
const MACRO_PRIORITY: Record<string, number> = {
  hokkaido: 90,
  tohoku: 80,
  kanto: 70,
  chubu: 60,
  kyushu: 55,
  kansai: 50,
  chugoku: 40,
  shikoku: 30,
  okinawa: 20,
};

interface Candidate {
  id: string;
  text: string;
  latitude: number;
  longitude: number;
  priority: number;
}

function isJa(locale: string): boolean {
  return locale.toLowerCase().startsWith("ja");
}

export function areaName(layer: HeatCellLayer, id: string, locale: string): string {
  const ja = isJa(locale);
  if (layer === "macro") {
    const label = MACRO_LABELS[id];
    return ja ? (label?.ja ?? id) : (label?.en ?? id);
  }
  if (layer === "prefecture") {
    const pref = JAPAN_PREFECTURES.find((p) => p.code === id);
    if (!pref) return id;
    return ja ? pref.nameJa : pref.name;
  }
  const city = getCity(id);
  if (!city) return id;
  return ja ? city.nameJa : city.name;
}

function bboxAreaSqKm(bbox: BoundaryBbox): number {
  const [minLat, minLng, maxLat, maxLng] = bbox;
  const latKm = (maxLat - minLat) * 111.32;
  const midLat = (minLat + maxLat) / 2;
  const lngKm = (maxLng - minLng) * 111.32 * Math.cos((midLat * Math.PI) / 180);
  return Math.abs(latKm * lngKm);
}

function labelOpacity(area: number, layer: HeatCellLayer): number {
  let t = 1;
  if (layer === "macro") {
    t = (8_500_000 - area) / (8_500_000 - MACRO_HEAT_MIN_AREA_SQ_KM);
  } else if (layer === "prefecture") {
    t = (MACRO_HEAT_MIN_AREA_SQ_KM - area) / (MACRO_HEAT_MIN_AREA_SQ_KM - PREFECTURE_HEAT_MIN_AREA_SQ_KM);
  } else {
    t = (PREFECTURE_HEAT_MIN_AREA_SQ_KM - area) / (PREFECTURE_HEAT_MIN_AREA_SQ_KM - PIN_MODE_ON_MAX_SQ_KM);
  }
  const x = Math.max(0, Math.min(1, t));
  return 0.72 + 0.28 * x;
}

function textWidth(text: string, fontSize: number): number {
  let width = 0;
  for (const ch of text) {
    width += ch.charCodeAt(0) > 255 ? fontSize : fontSize * 0.56;
  }
  return width;
}

function inView(latitude: number, longitude: number, view: MapRegionView): boolean {
  const halfLat = view.latitudeDelta / 2;
  const halfLng = view.longitudeDelta / 2;
  return (
    latitude >= view.latitude - halfLat &&
    latitude <= view.latitude + halfLat &&
    longitude >= view.longitude - halfLng &&
    longitude <= view.longitude + halfLng
  );
}

/**
 * Use the stored anchor when it is on screen. If this area covers most of the
 * frame but the anchor sits outside it (Tokyo's label is in the west, the
 * wards are in the east), pin the name to the middle of the visible overlap.
 */
function labelAnchor(
  latitude: number,
  longitude: number,
  bbox: BoundaryBbox,
  view: MapRegionView,
): { latitude: number; longitude: number } | null {
  if (inView(latitude, longitude, view)) return { latitude, longitude };
  const [minLat, minLng, maxLat, maxLng] = bbox;
  const halfLat = view.latitudeDelta / 2;
  const halfLng = view.longitudeDelta / 2;
  const viewMinLat = view.latitude - halfLat;
  const viewMaxLat = view.latitude + halfLat;
  const viewMinLng = view.longitude - halfLng;
  const viewMaxLng = view.longitude + halfLng;
  const overlapLat = Math.min(maxLat, viewMaxLat) - Math.max(minLat, viewMinLat);
  const overlapLng = Math.min(maxLng, viewMaxLng) - Math.max(minLng, viewMinLng);
  if (overlapLat <= 0 || overlapLng <= 0) return null;
  const fraction = (overlapLat * overlapLng) / (view.latitudeDelta * view.longitudeDelta);
  if (fraction < 0.45) return null;
  return {
    latitude: (Math.max(minLat, viewMinLat) + Math.min(maxLat, viewMaxLat)) / 2,
    longitude: (Math.max(minLng, viewMinLng) + Math.min(maxLng, viewMaxLng)) / 2,
  };
}

function candidatesFor(
  view: MapRegionView,
  layer: HeatCellLayer,
  locale: string,
): Candidate[] {
  const ja = isJa(locale);
  if (layer === "macro") {
    const items: Candidate[] = [];
    for (const macro of MACRO_REGIONS) {
      const coord = macroLabelCoordinate(macro.code);
      const label = MACRO_LABELS[macro.code];
      if (!coord || !label) continue;
      if (!inView(coord.latitude, coord.longitude, view)) continue;
      items.push({
        id: macro.code,
        text: ja ? label.ja : label.en,
        latitude: coord.latitude,
        longitude: coord.longitude,
        priority: MACRO_PRIORITY[macro.code] ?? 0,
      });
    }
    return items;
  }

  if (layer === "prefecture") {
    const items: Candidate[] = [];
    for (const pref of JAPAN_PREFECTURES) {
      const shape = getPrefectureBoundary(pref.code);
      if (!shape) continue;
      const [latitude, longitude] = shape.label;
      const anchor = labelAnchor(latitude, longitude, shape.bbox, view);
      if (!anchor) continue;
      items.push({
        id: pref.code,
        text: ja ? pref.nameJa : pref.name,
        latitude: anchor.latitude,
        longitude: anchor.longitude,
        priority: bboxAreaSqKm(shape.bbox),
      });
    }
    return items;
  }

  const items: Candidate[] = [];
  for (const code of municipalityCodesInView(view)) {
    const shape = getMunicipalityBoundary(code);
    const city = getCity(code);
    if (!shape || !city) continue;
    const [latitude, longitude] = shape.label;
    items.push({
      id: code,
      text: ja ? city.nameJa : city.name,
      latitude,
      longitude,
      priority: bboxAreaSqKm(shape.bbox),
    });
  }
  items.sort((a, b) => b.priority - a.priority);
  return items.slice(0, 48);
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

function overlaps(a: Box, b: Box, gap: number): boolean {
  return a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y;
}

/**
 * Place names for the current tier. Higher-priority (larger) areas keep their
 * label when two would overlap. Names only — never counts.
 */
export function areaLabelsForView(
  view: MapRegionView,
  layer: HeatCellLayer | "pins",
  locale: string,
  width: number,
  height: number,
): AreaLabel[] {
  if (layer === "pins" || width < 2 || height < 2) return [];
  if (view.latitudeDelta <= 0 || view.longitudeDelta <= 0) return [];

  const fontSize = layer === "macro" ? 13 : layer === "prefecture" ? 12 : 11;
  const opacity = labelOpacity(viewportAreaSqKm(view), layer);
  const west = view.longitude - view.longitudeDelta / 2;
  const north = view.latitude + view.latitudeDelta / 2;
  const placed: Box[] = [];
  const labels: AreaLabel[] = [];
  const items = candidatesFor(view, layer, locale).sort((a, b) => b.priority - a.priority);

  for (const item of items) {
    const x = ((item.longitude - west) / view.longitudeDelta) * width;
    const y = ((north - item.latitude) / view.latitudeDelta) * height;
    if (x < -8 || y < -8 || x > width + 8 || y > height + 8) continue;
    const w = textWidth(item.text, fontSize);
    const h = fontSize;
    let box: Box = { x: x - w / 2, y: y - h / 2, w, h };
    const mustShow = layer === "macro";
    if (placed.some((other) => overlaps(box, other, 6))) {
      const shifts = [
        [0, 16],
        [0, -16],
        [18, 8],
        [-18, 8],
        [0, 28],
      ];
      let placedBox: Box | null = null;
      for (const [dx, dy] of shifts) {
        const nudged = { x: box.x + dx, y: box.y + dy, w, h };
        if (nudged.x < 0 || nudged.y < 0 || nudged.x + w > width || nudged.y + h > height) continue;
        if (!placed.some((other) => overlaps(nudged, other, 4))) {
          placedBox = nudged;
          break;
        }
      }
      if (!placedBox && !mustShow) continue;
      box = placedBox ?? box;
    }
    placed.push(box);
    labels.push({
      id: item.id,
      text: item.text,
      latitude: item.latitude + ((box.y + h / 2 - y) / height) * view.latitudeDelta * -1,
      longitude: item.longitude + ((box.x + w / 2 - x) / width) * view.longitudeDelta,
      opacity,
      fontSize,
    });
  }
  return labels;
}
