import { STREET_CROSSFADE_MS } from "./basemap";
import { simplifyRing } from "./japanLandCompact";
import { JAPAN_FIT_BOX, JAPAN_FIT_INSETS, mercatorX, mercatorY } from "./lock";
import { MAP_LAND_COLOR, MAP_SEA_COLOR } from "./maplibreStyle";
import { MACRO_REGIONS } from "./regions/macroRegions";
import { macroFillRings } from "./regions/boundaries/prefectureDisplay";
import type { MapCoordinate } from "./regions/boundaries/types";

/** Neutral dark land while macro counts have not arrived. */
export const JAPAN_BOOT_LAND_COLOR = MAP_LAND_COLOR;
export const JAPAN_BOOT_SIMPLIFY_DEG = 0.12;
export const JAPAN_BOOT_MIN_RING_AREA = 0.008;
export const JAPAN_BOOT_VIEW = 1000;
export const JAPAN_BOOT_STORAGE_KEY = "citizen-report.boot.macro.v1";

function ringArea(ring: MapCoordinate[]): number {
  let area = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const a = ring[i]!;
    const b = ring[i + 1]!;
    area += a.longitude * b.latitude - b.longitude * a.latitude;
  }
  return Math.abs(area / 2);
}

function project(lng: number, lat: number): [number, number] {
  const x0 = mercatorX(JAPAN_FIT_BOX.minLng);
  const x1 = mercatorX(JAPAN_FIT_BOX.maxLng);
  const y0 = mercatorY(JAPAN_FIT_BOX.maxLat);
  const y1 = mercatorY(JAPAN_FIT_BOX.minLat);
  const x = ((mercatorX(lng) - x0) / (x1 - x0)) * JAPAN_BOOT_VIEW;
  const y = ((mercatorY(lat) - y0) / (y1 - y0)) * JAPAN_BOOT_VIEW;
  return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
}

function keepRings(rings: MapCoordinate[][]): MapCoordinate[][] {
  const simplified = rings
    .map((ring) => simplifyRing(ring, JAPAN_BOOT_SIMPLIFY_DEG))
    .filter((ring) => ring.length >= 5)
    .map((ring) => ({ ring, area: ringArea(ring) }))
    .sort((a, b) => b.area - a.area);
  if (!simplified.length) return [];
  const kept = [simplified[0]!.ring];
  for (const item of simplified.slice(1)) {
    if (item.area >= JAPAN_BOOT_MIN_RING_AREA) kept.push(item.ring);
  }
  return kept;
}

function pathD(rings: MapCoordinate[][]): string {
  return rings
    .map((ring) => {
      const parts: string[] = [];
      for (let i = 0; i < ring.length; i++) {
        const [x, y] = project(ring[i]!.longitude, ring[i]!.latitude);
        parts.push(`${i === 0 ? "M" : "L"}${x} ${y}`);
      }
      return `${parts.join("")}Z`;
    })
    .join("");
}

/** Tiny mercator SVG of the nine 地方, for the WebView first paint. */
export function japanBootSvgMarkup(fill = JAPAN_BOOT_LAND_COLOR): string {
  const paths = MACRO_REGIONS.map((region) => {
    const d = pathD(keepRings(macroFillRings(region.code)));
    if (!d) return "";
    return `<path data-region="${region.code}" fill="${fill}" d="${d}"/>`;
  }).join("");
  return `<svg id="cr-boot-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${JAPAN_BOOT_VIEW} ${JAPAN_BOOT_VIEW}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${paths}</svg>`;
}

export function japanBootPreviewCss(): string {
  const { top, right, bottom, left } = JAPAN_FIT_INSETS;
  return (
    "#cr-boot{position:absolute;inset:0;padding:" +
    top +
    "px " +
    right +
    "px " +
    bottom +
    "px " +
    left +
    "px;box-sizing:border-box;pointer-events:none;z-index:4;opacity:1;transition:opacity " +
    STREET_CROSSFADE_MS +
    "ms ease;background:" +
    MAP_SEA_COLOR +
    ";}" +
    "#cr-boot.cr-boot-hide{opacity:0;}" +
    "#cr-boot svg{width:100%;height:100%;display:block;overflow:visible;}"
  );
}

/** Inline SVG + sync localStorage tint. Runs before MapLibre JS. */
export function japanBootPreviewHtml(): string {
  return (
    `<div id="cr-boot">${japanBootSvgMarkup()}</div>` +
    `<script>(function(){function paint(by){var n=document.getElementById("cr-boot");if(!n)return;var ps=n.querySelectorAll("[data-region]");for(var i=0;i<ps.length;i++){var c=by&&by[ps[i].getAttribute("data-region")];ps[i].setAttribute("fill",c||"${JAPAN_BOOT_LAND_COLOR}");}}window.__CR_SET_BOOT_HEAT=paint;try{paint(JSON.parse(localStorage.getItem("${JAPAN_BOOT_STORAGE_KEY}")||"{}"));}catch(e){}})();</script>`
  );
}

export function bootMacroFillById(
  cells: { id: string; layer: string; color: string; count: number }[],
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const cell of cells) {
    if (cell.layer === "macro" && cell.count >= 0) out[cell.id] = cell.color;
  }
  return out;
}
