import { heatOverlayOpacity } from "./heatFillStyle";
import { decodeJapanLandCompact, encodeJapanLandCompact } from "./japanLandCompact";
import { macroFillRings } from "./regions/boundaries/prefectureDisplay";
import { getMunicipalityBoundary, getPrefectureBoundary } from "./regions/boundaries";
import type { HeatCell } from "./mapDensity";
import type { MapCoordinate } from "./regions/boundaries/types";

export type GeoJsonFC = {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    id?: string | number;
    properties: Record<string, unknown>;
    geometry: {
      type: "MultiPolygon" | "MultiLineString" | "Point";
      coordinates: unknown;
    };
  }>;
};

export const EMPTY_FC: GeoJsonFC = { type: "FeatureCollection", features: [] };

function ringToLngLat(ring: MapCoordinate[]): [number, number][] {
  const coords: [number, number][] = ring.map((p) => [p.longitude, p.latitude]);
  const first = coords[0];
  const last = coords[coords.length - 1];
  if (first && last && (first[0] !== last[0] || first[1] !== last[1])) {
    coords.push([first[0], first[1]]);
  }
  return coords;
}

function ringsToMultiPolygon(rings: MapCoordinate[][]): {
  type: "MultiPolygon";
  coordinates: [number, number][][][];
} | null {
  const polys = rings
    .filter((ring) => ring.length >= 3)
    .map((ring) => [ringToLngLat(ring)]);
  if (!polys.length) return null;
  return { type: "MultiPolygon", coordinates: polys };
}

export function japanLandGeoJSON(): GeoJsonFC {
  const rings = decodeJapanLandCompact(encodeJapanLandCompact()).filter((ring) => ring.length >= 4);
  if (!rings.length) return EMPTY_FC;
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {},
        geometry: { type: "MultiPolygon", coordinates: rings.map((ring) => [ring]) },
      },
    ],
  };
}

function ringsForCell(cell: HeatCell): MapCoordinate[][] {
  if (cell.layer === "macro") return macroFillRings(cell.id);
  if (cell.layer === "prefecture") {
    const shape = getPrefectureBoundary(cell.id);
    return shape
      ? shape.rings.map((ring) => ring.map(([lat, lng]) => ({ latitude: lat, longitude: lng })))
      : [];
  }
  const shape = getMunicipalityBoundary(cell.id);
  return shape
    ? shape.rings.map((ring) => ring.map(([lat, lng]) => ({ latitude: lat, longitude: lng })))
    : [];
}

function colorWithAlpha(color: string, alpha: number): string {
  const a = Math.max(0, Math.min(1, alpha));
  const hex = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (hex) {
    const n = parseInt(hex[1], 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }
  const rgb = /^rgba?\((\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(color.trim());
  if (rgb) return `rgba(${rgb[1]},${rgb[2]},${rgb[3]},${a})`;
  return color;
}

export function heatPartsToGeoJSON(
  parts: Array<{
    cell: { id: string; layer: string; count: number; color: string };
    rings: MapCoordinate[][];
  }>,
  reveal = 1,
): GeoJsonFC {
  const features: GeoJsonFC["features"] = [];
  for (const part of parts) {
    const geom = ringsToMultiPolygon(part.rings);
    if (!geom) continue;
    const fillOpacity = heatOverlayOpacity(part.cell.count, reveal);
    features.push({
      type: "Feature",
      id: part.cell.id,
      properties: {
        id: part.cell.id,
        layer: part.cell.layer,
        count: part.cell.count,
        color: colorWithAlpha(part.cell.color, fillOpacity),
        fillOpacity,
      },
      geometry: geom,
    });
  }
  return { type: "FeatureCollection", features };
}

export function heatCellsToGeoJSON(
  cells: Array<HeatCell & { color: string }>,
  reveal = 1,
): GeoJsonFC {
  return heatPartsToGeoJSON(
    cells.map((cell) => ({ cell, rings: ringsForCell(cell) })),
    reveal,
  );
}

export function labelsToGeoJSON(
  labels: Array<{
    id: string;
    text: string;
    latitude: number;
    longitude: number;
    opacity: number;
    fontSize: number;
  }>,
): GeoJsonFC {
  return {
    type: "FeatureCollection",
    features: labels.map((label, i) => ({
      type: "Feature",
      properties: {
        id: label.id,
        text: label.text,
        opacity: label.opacity,
        fontSize: label.fontSize,
        priority: labels.length - i,
      },
      geometry: { type: "Point", coordinates: [label.longitude, label.latitude] },
    })),
  };
}

export function dotsToGeoJSON(
  dots: Array<{
    id: string;
    latitude: number;
    longitude: number;
    radius: number;
    kind: "cluster" | "pin";
    expansionLatitude?: number;
    expansionLongitude?: number;
    expansionLatitudeDelta?: number;
    expansionLongitudeDelta?: number;
  }>,
): GeoJsonFC {
  return {
    type: "FeatureCollection",
    features: dots.map((dot) => ({
      type: "Feature",
      properties: {
        id: dot.id,
        radius: dot.radius,
        kind: dot.kind,
        expansionLatitude: dot.expansionLatitude ?? null,
        expansionLongitude: dot.expansionLongitude ?? null,
        expansionLatitudeDelta: dot.expansionLatitudeDelta ?? null,
        expansionLongitudeDelta: dot.expansionLongitudeDelta ?? null,
      },
      geometry: { type: "Point", coordinates: [dot.longitude, dot.latitude] },
    })),
  };
}

export function iconsToGeoJSON(
  icons: Array<{
    id: string;
    latitude: number;
    longitude: number;
    icon: string;
    selected: boolean;
  }>,
): GeoJsonFC {
  return {
    type: "FeatureCollection",
    features: icons.map((icon) => ({
      type: "Feature",
      properties: { id: icon.id, icon: icon.icon, selected: icon.selected },
      geometry: { type: "Point", coordinates: [icon.longitude, icon.latitude] },
    })),
  };
}

export function userDotGeoJSON(point: { latitude: number; longitude: number } | null): GeoJsonFC {
  if (!point) return EMPTY_FC;
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {},
        geometry: { type: "Point", coordinates: [point.longitude, point.latitude] },
      },
    ],
  };
}
