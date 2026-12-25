import type { HeatCellLayer } from "./mapDensity";
import type { MapRegionView } from "./mapView";
import {
  getMunicipalityBoundary,
  getPrefectureBoundary,
  macroLabelCoordinate,
  municipalityCodesInView,
} from "./regions/boundaries";
import type { BoundaryBbox } from "./regions/boundaries/types";
import { JAPAN_PREFECTURES } from "./regions/catalog";
import { getCity } from "./regions/cities";
import { getMacroRegion, MACRO_REGIONS } from "./regions/macroRegions";

export interface AreaLabel {
  id: string;
  text: string;
  latitude: number;
  longitude: number;
  /** 0–1. Slightly stronger for larger on-screen areas. */
  opacity: number;
  fontSize: number;
}

/** Extra pixels around each glyph before collision. */
export const LABEL_COLLISION_PAD = 10;
/** Minimum gap between padded label boxes. */
export const LABEL_COLLISION_GAP = 14;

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

/** Fallback when the region mesh is not loaded yet. Larger regions win. */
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

/** Skip a name when its visible land is smaller than this on the short axis. */
const MIN_SIDE_PX: Record<HeatCellLayer, number> = {
  macro: 36,
  prefecture: 48,
  municipality: 64,
};

/** Skip a name when its visible land is a tiny fraction of the phone screen. */
const MIN_AREA_FRAC: Record<HeatCellLayer, number> = {
  macro: 0.012,
  prefecture: 0.018,
  municipality: 0.052,
};

const FONT_SIZE: Record<HeatCellLayer, number> = {
  macro: 13,
  prefecture: 12,
  municipality: 11,
};

interface Candidate {
  id: string;
  text: string;
  latitude: number;
  longitude: number;
  priority: number;
  pixelArea: number;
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

export function countsByAreaId(
  cells: Iterable<{ id: string; count: number }>,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const cell of cells) counts.set(cell.id, cell.count);
  return counts;
}

function unionBbox(bboxes: BoundaryBbox[]): BoundaryBbox | undefined {
  if (bboxes.length === 0) return undefined;
  let minLat = 90;
  let minLng = 180;
  let maxLat = -90;
  let maxLng = -180;
  for (const [a, b, c, d] of bboxes) {
    if (a < minLat) minLat = a;
    if (b < minLng) minLng = b;
    if (c > maxLat) maxLat = c;
    if (d > maxLng) maxLng = d;
  }
  return [minLat, minLng, maxLat, maxLng];
}

function mainlandPrefectureBbox(pref: string): BoundaryBbox | undefined {
  const stored = getPrefectureBoundary(pref)?.bbox;
  const seat = JAPAN_PREFECTURES.find((item) => item.code === pref);
  if (!stored) return undefined;
  const [minLat, minLng, maxLat, maxLng] = stored;
  if (maxLat - minLat < 8 && maxLng - minLng < 8) return stored;
  if (!seat) return stored;
  return [seat.latitude - 0.8, seat.longitude - 0.9, seat.latitude + 0.8, seat.longitude + 0.9];
}

function bboxForMacro(code: string): BoundaryBbox | undefined {
  const macro = getMacroRegion(code);
  if (!macro) return undefined;
  return unionBbox(
    macro.prefectureCodes
      .map((pref) => mainlandPrefectureBbox(pref))
      .filter((bbox): bbox is BoundaryBbox => Boolean(bbox)),
  );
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

function visiblePixelBox(
  bbox: BoundaryBbox,
  view: MapRegionView,
  width: number,
  height: number,
): { x: number; y: number; w: number; h: number } | null {
  const [minLat, minLng, maxLat, maxLng] = bbox;
  const west = view.longitude - view.longitudeDelta / 2;
  const south = view.latitude - view.latitudeDelta / 2;
  const east = west + view.longitudeDelta;
  const north = south + view.latitudeDelta;
  const visWest = Math.max(minLng, west);
  const visEast = Math.min(maxLng, east);
  const visSouth = Math.max(minLat, south);
  const visNorth = Math.min(maxLat, north);
  if (visEast <= visWest || visNorth <= visSouth) return null;
  return {
    x: ((visWest - west) / view.longitudeDelta) * width,
    y: ((north - visNorth) / view.latitudeDelta) * height,
    w: ((visEast - visWest) / view.longitudeDelta) * width,
    h: ((visNorth - visSouth) / view.latitudeDelta) * height,
  };
}

function largeEnoughOnScreen(
  box: { w: number; h: number },
  layer: HeatCellLayer,
  width: number,
  height: number,
  labelW: number,
  labelH: number,
): boolean {
  const short = Math.min(box.w, box.h);
  if (short < MIN_SIDE_PX[layer]) return false;
  if (box.w * box.h < width * height * MIN_AREA_FRAC[layer]) return false;
  if (box.w < labelW * 1.05 || box.h < labelH * 1.15) return false;
  return true;
}

function textWidth(text: string, fontSize: number): number {
  let width = 0;
  for (const ch of text) {
    width += ch.charCodeAt(0) > 255 ? fontSize : fontSize * 0.56;
  }
  return width;
}

function reportBoost(count: number | undefined): number {
  return (count ?? 0) > 0 ? 2.2 : 1;
}

function candidatesFor(
  view: MapRegionView,
  layer: HeatCellLayer,
  locale: string,
  width: number,
  height: number,
  counts: ReadonlyMap<string, number> | undefined,
  fontSize: number,
): Candidate[] {
  const ja = isJa(locale);
  const labelH = fontSize;
  const items: Candidate[] = [];

  if (layer === "macro") {
    for (const macro of MACRO_REGIONS) {
      const coord = macroLabelCoordinate(macro.code);
      const label = MACRO_LABELS[macro.code];
      if (!coord || !label) continue;
      const text = ja ? label.ja : label.en;
      const bbox = bboxForMacro(macro.code);
      const pixels = bbox ? visiblePixelBox(bbox, view, width, height) : null;
      if (pixels) {
        if (!largeEnoughOnScreen(pixels, layer, width, height, textWidth(text, fontSize), labelH)) {
          continue;
        }
      } else if (!inView(coord.latitude, coord.longitude, view)) {
        continue;
      }
      const pixelArea = pixels ? pixels.w * pixels.h : (MACRO_PRIORITY[macro.code] ?? 0);
      items.push({
        id: macro.code,
        text,
        latitude: coord.latitude,
        longitude: coord.longitude,
        pixelArea,
        priority: pixelArea * reportBoost(counts?.get(macro.code)),
      });
    }
    return items;
  }

  if (layer === "prefecture") {
    for (const pref of JAPAN_PREFECTURES) {
      const shape = getPrefectureBoundary(pref.code);
      if (!shape) continue;
      const pixels = visiblePixelBox(shape.bbox, view, width, height);
      if (!pixels) continue;
      const text = ja ? pref.nameJa : pref.name;
      if (!largeEnoughOnScreen(pixels, layer, width, height, textWidth(text, fontSize), labelH)) {
        continue;
      }
      const [latitude, longitude] = shape.label;
      const anchor = labelAnchor(latitude, longitude, shape.bbox, view);
      if (!anchor) continue;
      const pixelArea = pixels.w * pixels.h;
      items.push({
        id: pref.code,
        text,
        latitude: anchor.latitude,
        longitude: anchor.longitude,
        pixelArea,
        priority: pixelArea * reportBoost(counts?.get(pref.code)),
      });
    }
    return items;
  }

  for (const code of municipalityCodesInView(view)) {
    const shape = getMunicipalityBoundary(code);
    const city = getCity(code);
    if (!shape || !city) continue;
    const pixels = visiblePixelBox(shape.bbox, view, width, height);
    if (!pixels) continue;
    const text = ja ? city.nameJa : city.name;
    if (!largeEnoughOnScreen(pixels, layer, width, height, textWidth(text, fontSize), labelH)) {
      continue;
    }
    const [latitude, longitude] = shape.label;
    const anchor = labelAnchor(latitude, longitude, shape.bbox, view);
    if (!anchor) continue;
    const pixelArea = pixels.w * pixels.h;
    items.push({
      id: code,
      text,
      latitude: anchor.latitude,
      longitude: anchor.longitude,
      pixelArea,
      priority: pixelArea * reportBoost(counts?.get(code)),
    });
  }
  return items;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

function overlaps(a: Box, b: Box, gap: number): boolean {
  return (
    a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y
  );
}

/**
 * Place names for the current tier. Larger on-screen areas (and areas with
 * reports) keep their title; overlapping or tiny names are skipped.
 */
export function areaLabelsForView(
  view: MapRegionView,
  layer: HeatCellLayer | "pins",
  locale: string,
  width: number,
  height: number,
  counts?: ReadonlyMap<string, number>,
): AreaLabel[] {
  if (layer === "pins" || width < 2 || height < 2) return [];
  if (view.latitudeDelta <= 0 || view.longitudeDelta <= 0) return [];

  const fontSize = FONT_SIZE[layer];
  const west = view.longitude - view.longitudeDelta / 2;
  const north = view.latitude + view.latitudeDelta / 2;
  const placed: Box[] = [];
  const labels: AreaLabel[] = [];
  const items = candidatesFor(view, layer, locale, width, height, counts, fontSize).sort(
    (a, b) => b.priority - a.priority,
  );
  const screen = width * height;

  for (const item of items) {
    const x = ((item.longitude - west) / view.longitudeDelta) * width;
    const y = ((north - item.latitude) / view.latitudeDelta) * height;
    if (x < 8 || y < 8 || x > width - 8 || y > height - 8) continue;
    const w = textWidth(item.text, fontSize);
    const h = fontSize;
    const box: Box = {
      x: x - w / 2 - LABEL_COLLISION_PAD,
      y: y - h / 2 - LABEL_COLLISION_PAD,
      w: w + LABEL_COLLISION_PAD * 2,
      h: h + LABEL_COLLISION_PAD * 2,
    };
    if (box.x < -4 || box.y < -4 || box.x + box.w > width + 4 || box.y + box.h > height + 4) {
      continue;
    }
    if (placed.some((other) => overlaps(box, other, LABEL_COLLISION_GAP))) continue;
    placed.push(box);
    const frac = Math.min(1, item.pixelArea / Math.max(screen * 0.08, 1));
    labels.push({
      id: item.id,
      text: item.text,
      latitude: item.latitude,
      longitude: item.longitude,
      opacity: 0.82 + 0.16 * frac,
      fontSize,
    });
  }
  return labels;
}
