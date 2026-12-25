import {
  CLUSTER_DOT_COLOR,
  CLUSTER_DOT_HALO_COLOR,
  CLUSTER_DOT_HALO_OPACITY,
  DARK_TILE_LAND_COLOR,
  PIN_CLUSTER_RADIUS_MAX,
  PIN_CLUSTER_RADIUS_MIN,
  PIN_DOT_FILL_OPACITY,
  PIN_DOT_RADIUS,
  REPORT_CLUSTER_MAX_ZOOM,
  REPORT_CLUSTER_MIN_POINTS,
  REPORT_CLUSTER_RADIUS,
  STREET_CROSSFADE_MS,
} from "./basemap";
import {
  ADMIN_BORDER_COLOR,
  ADMIN_BORDER_MACRO_COLOR,
  ADMIN_BORDER_MACRO_WIDTH_STOPS,
  ADMIN_BORDER_MUNICIPALITY_COLOR,
  ADMIN_BORDER_MUNICIPALITY_DASHARRAY,
  ADMIN_BORDER_MUNICIPALITY_WIDTH_STOPS,
  ADMIN_BORDER_PREFECTURE_WIDTH_STOPS,
  adminLineWidthExpression,
  adminMacroLineOpacity,
  adminMunicipalityLineOpacity,
  adminPrefectureLineOpacity,
} from "./adminBorders";
import {
  japanFillZoom,
  japanFitCamera,
  japanMaxBounds,
  japanMaxBoundsForViewport,
  JAPAN_MIN_FILL,
  MAPLIBRE_WORLD_PX,
} from "./lock";
import {
  DENSITY_BUCKETS,
  countToColor,
  type HeatCellLayer,
} from "./mapDensity";
import { HEAT_FILL_OPACITY, LAND_FILL_OPACITY } from "./heatFillStyle";
import type { MapRegionView } from "./mapView";

/** OpenFreeMap Tokyo CDN — OpenMapTiles vector tiles, no key. */
export const OPENFREEMAP_TILEJSON_URL = "https://tiles.openfreemap.org/planet";
/**
 * Dated planet path lives in TileJSON (`/planet/<build>/{z}/{x}/{y}.pbf`).
 * The undated `/planet/{z}/{x}/{y}.pbf` wildcard returns empty 0-byte tiles.
 */
export const OPENFREEMAP_TILES_URL = "https://tiles.openfreemap.org/planet/{z}/{x}/{y}.pbf";
/**
 * OpenFreeMap planet tiles stop at z14. Without this, MapLibre defaults to
 * maxzoom 22 and requests empty z15–z18 tiles instead of overzooming z14.
 */
export const OPENFREEMAP_MAXZOOM = 14;
export const OPENFREEMAP_MINZOOM = 0;
export const MAPLIBRE_CDN_URL =
  "https://cdn.jsdelivr.net/npm/maplibre-gl@5.24.2/dist/maplibre-gl.js";
export const OPENFREEMAP_GLYPHS_URL = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";
export const OPENFREEMAP_ATTRIBUTION =
  '© <a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>';

export const MAP_SEA_COLOR = "#0c121f";
export const MAP_LAND_COLOR = DARK_TILE_LAND_COLOR;
export const MAP_LAND_CHARCOAL = "#1d2230";
export const MAP_COAST_COLOR = "rgba(232, 238, 247, 0.58)";
export const MAP_INTERNAL_LINE_COLOR = ADMIN_BORDER_COLOR;
export const MAP_INTERNAL_MACRO_LINE_COLOR = ADMIN_BORDER_MACRO_COLOR;
export const MAP_INTERNAL_MUNICIPALITY_LINE_COLOR = ADMIN_BORDER_MUNICIPALITY_COLOR;
export const MAP_LABEL_COLOR = "#e8eef7";
export const MAP_LABEL_HALO = "rgba(11, 18, 32, 0.92)";
export const MAP_MAX_ZOOM = 18;

/** Light street-view sheet (warm paper, not the dark heatmap). */
export const STREET_LAND_COLOR = "#f4f3ef";
export const STREET_SEA_COLOR = "#d7e6f5";
export const STREET_PARK_COLOR = "#d9ead3";
export const STREET_WATER_COLOR = "#b8d8f8";
export const STREET_PATH_COLOR = "#ddd6c8";
export const STREET_ROAD_MINOR_COLOR = "#ffffff";
export const STREET_ROAD_MINOR_CASE = "#d4cfc4";
export const STREET_ROAD_MAJOR_COLOR = "#f6d37a";
export const STREET_ROAD_MAJOR_CASE = "#e0a85a";
export const STREET_MOTORWAY_COLOR = "#f0a15c";
export const STREET_MOTORWAY_CASE = "#d47838";
export const STREET_BUILDING_COLOR = "#e6e2da";
export const STREET_LABEL_COLOR = "#2b2b2b";
export const STREET_LABEL_HALO = "#ffffff";
export { STREET_CROSSFADE_MS, JAPAN_MIN_FILL };

const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

/**
 * geojson-vt Douglas-Peucker in tile pixels. 0.3 keeps z3.5 Japan speckle-free
 * while z8–z14 still overzooms native N03 vertices (`maxzoom` 18).
 */
export const HEAT_GEOJSON_TOLERANCE = 0.3;
export const HEAT_GEOJSON_MAXZOOM = 18;
export const HEAT_GEOJSON_BUFFER = 128;

function heatGeoJsonSource(): {
  type: "geojson";
  data: GeoJSON.FeatureCollection;
  promoteId: "code";
  tolerance: number;
  buffer: number;
  maxzoom: number;
} {
  return {
    type: "geojson",
    data: EMPTY,
    promoteId: "code",
    tolerance: HEAT_GEOJSON_TOLERANCE,
    buffer: HEAT_GEOJSON_BUFFER,
    maxzoom: HEAT_GEOJSON_MAXZOOM,
  };
}

export const MAPLIBRE_SOURCE_IDS = {
  openmaptiles: "openmaptiles",
  japanLand: "cr-japan-land",
  heat: "cr-heat-municipality",
  heatMacro: "cr-heat-macro",
  heatPrefecture: "cr-heat-prefecture",
  labels: "cr-labels",
  dots: "cr-dots",
  icons: "cr-icons",
  user: "cr-user",
} as const;

export const MAPLIBRE_LAYER_IDS = {
  background: "cr-background",
  water: "cr-water",
  japanLand: "cr-japan-land-fill",
  heatFill: "cr-heat-fill",
  heatMacro: "cr-heat-macro",
  heatPrefecture: "cr-heat-prefecture",
  coast: "cr-coast",
  internalMacro: "cr-admin-macro",
  internalPrefecture: "cr-admin-prefecture",
  internalMunicipality: "cr-admin-municipality",
  park: "cr-street-park",
  river: "cr-street-river",
  roadPath: "cr-street-path",
  roadMinorCase: "cr-street-minor-case",
  roadMinor: "cr-street-minor",
  roadMajorCase: "cr-street-major-case",
  roadMajor: "cr-street-major",
  roadMotorwayCase: "cr-street-motorway-case",
  roadMotorway: "cr-street-motorway",
  building: "cr-street-building",
  roadLabel: "cr-street-road-label",
  placeLabel: "cr-street-place-label",
  areaLabel: "cr-area-label",
  dotsHalo: "cr-dots-halo",
  dots: "cr-dots",
  icons: "cr-icons",
  user: "cr-user",
} as const;

export const STREET_LAYER_IDS = [
  MAPLIBRE_LAYER_IDS.park,
  MAPLIBRE_LAYER_IDS.river,
  MAPLIBRE_LAYER_IDS.roadPath,
  MAPLIBRE_LAYER_IDS.roadMinorCase,
  MAPLIBRE_LAYER_IDS.roadMinor,
  MAPLIBRE_LAYER_IDS.roadMajorCase,
  MAPLIBRE_LAYER_IDS.roadMajor,
  MAPLIBRE_LAYER_IDS.roadMotorwayCase,
  MAPLIBRE_LAYER_IDS.roadMotorway,
  MAPLIBRE_LAYER_IDS.building,
  MAPLIBRE_LAYER_IDS.roadLabel,
  MAPLIBRE_LAYER_IDS.placeLabel,
] as const;

export const HEAT_LAYER_IDS = [
  MAPLIBRE_LAYER_IDS.heatMacro,
  MAPLIBRE_LAYER_IDS.heatPrefecture,
  MAPLIBRE_LAYER_IDS.heatFill,
  MAPLIBRE_LAYER_IDS.internalMacro,
  MAPLIBRE_LAYER_IDS.internalPrefecture,
  MAPLIBRE_LAYER_IDS.internalMunicipality,
  MAPLIBRE_LAYER_IDS.areaLabel,
] as const;

function zoomWidth(stops: [number, number][]): unknown {
  const expr: unknown[] = ["interpolate", ["linear"], ["zoom"]];
  for (const [z, w] of stops) expr.push(z, w);
  return expr;
}

function lineLayer(
  id: string,
  filter: unknown,
  paint: Record<string, unknown>,
  minzoom: number,
): Record<string, unknown> {
  const layer: Record<string, unknown> = {
    id,
    type: "line",
    source: MAPLIBRE_SOURCE_IDS.openmaptiles,
    "source-layer": "transportation",
    paint,
    layout: { "line-join": "round", "line-cap": "round" },
    minzoom,
  };
  if (filter) layer.filter = filter;
  return layer;
}

function hexToRgba(hex: string, alpha: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return hex;
  const n = parseInt(match[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

export function heatFillLayerForSource(sourceId: string): string | undefined {
  if (sourceId === MAPLIBRE_SOURCE_IDS.heatMacro) return MAPLIBRE_LAYER_IDS.heatMacro;
  if (sourceId === MAPLIBRE_SOURCE_IDS.heatPrefecture) return MAPLIBRE_LAYER_IDS.heatPrefecture;
  if (sourceId === MAPLIBRE_SOURCE_IDS.heat) return MAPLIBRE_LAYER_IDS.heatFill;
  return undefined;
}

function heatCountStepExpression(countExpr: unknown[]): unknown[] {
  const stops: unknown[] = [
    "step",
    countExpr,
    hexToRgba(DENSITY_BUCKETS[0]!.color, LAND_FILL_OPACITY),
  ];
  for (const bucket of DENSITY_BUCKETS.slice(1)) {
    stops.push(bucket.min, hexToRgba(bucket.color, HEAT_FILL_OPACITY));
  }
  return stops;
}

/**
 * `fill-color` from `feature-state.count`.
 * Pending (`countsReady=false`): missing state is dark land `#232227`.
 * Ready: `null` coalesces to `0` → `#86efac`. The heatmap API omits zeros.
 */
export function heatCountFillExpression(countsReady = false): unknown[] {
  if (!countsReady) {
    return [
      "case",
      ["==", ["typeof", ["feature-state", "count"]], "number"],
      heatCountStepExpression(["feature-state", "count"]),
      MAP_LAND_COLOR,
    ];
  }
  return heatCountStepExpression(["coalesce", ["feature-state", "count"], 0]);
}

/** Bucket hex for tests / replay logic (opacity is applied in the paint expression). */
export function evaluateHeatCountFill(count: number | null, countsReady: boolean): string {
  if (!countsReady) return MAP_LAND_COLOR;
  return countToColor(count ?? 0);
}

/** MapLibre style: dark Japan heatmap + light street layers in one GPU scene. */
export function buildCitizenMapStyle(): Record<string, unknown> {
  return {
    version: 8,
    name: "citizen-report-japan",
    glyphs: OPENFREEMAP_GLYPHS_URL,
    sources: {
      [MAPLIBRE_SOURCE_IDS.openmaptiles]: {
        type: "vector",
        url: OPENFREEMAP_TILEJSON_URL,
        minzoom: OPENFREEMAP_MINZOOM,
        maxzoom: OPENFREEMAP_MAXZOOM,
        attribution: "",
      },
      [MAPLIBRE_SOURCE_IDS.japanLand]: { type: "geojson", data: EMPTY },
      [MAPLIBRE_SOURCE_IDS.heat]: heatGeoJsonSource(),
      [MAPLIBRE_SOURCE_IDS.heatMacro]: heatGeoJsonSource(),
      [MAPLIBRE_SOURCE_IDS.heatPrefecture]: heatGeoJsonSource(),
      [MAPLIBRE_SOURCE_IDS.labels]: { type: "geojson", data: EMPTY },
      [MAPLIBRE_SOURCE_IDS.dots]: {
        type: "geojson",
        data: EMPTY,
        cluster: true,
        clusterMaxZoom: REPORT_CLUSTER_MAX_ZOOM,
        clusterRadius: REPORT_CLUSTER_RADIUS,
        clusterMinPoints: REPORT_CLUSTER_MIN_POINTS,
      },
      [MAPLIBRE_SOURCE_IDS.icons]: { type: "geojson", data: EMPTY },
      [MAPLIBRE_SOURCE_IDS.user]: { type: "geojson", data: EMPTY },
    },
    layers: [
      {
        id: MAPLIBRE_LAYER_IDS.background,
        type: "background",
        paint: { "background-color": MAP_SEA_COLOR },
      },
      {
        id: MAPLIBRE_LAYER_IDS.water,
        type: "fill",
        source: MAPLIBRE_SOURCE_IDS.openmaptiles,
        "source-layer": "water",
        minzoom: 11,
        paint: { "fill-color": MAP_SEA_COLOR, "fill-opacity": 0 },
      },
      {
        id: MAPLIBRE_LAYER_IDS.japanLand,
        type: "fill",
        source: MAPLIBRE_SOURCE_IDS.japanLand,
        paint: { "fill-color": MAP_LAND_COLOR, "fill-opacity": 1 },
      },
      {
        id: MAPLIBRE_LAYER_IDS.heatMacro,
        type: "fill",
        source: MAPLIBRE_SOURCE_IDS.heatMacro,
        filter: ["==", ["get", "role"], "fill"],
        paint: {
          "fill-color": heatCountFillExpression(),
          "fill-opacity": 1,
        },
      },
      {
        id: MAPLIBRE_LAYER_IDS.heatPrefecture,
        type: "fill",
        source: MAPLIBRE_SOURCE_IDS.heatPrefecture,
        filter: ["==", ["get", "role"], "fill"],
        paint: {
          "fill-color": heatCountFillExpression(),
          "fill-opacity": 0,
        },
      },
      {
        id: MAPLIBRE_LAYER_IDS.heatFill,
        type: "fill",
        source: MAPLIBRE_SOURCE_IDS.heat,
        filter: ["==", ["get", "role"], "fill"],
        paint: {
          "fill-color": heatCountFillExpression(),
          "fill-opacity": 0,
        },
      },
      {
        id: MAPLIBRE_LAYER_IDS.park,
        type: "fill",
        source: MAPLIBRE_SOURCE_IDS.openmaptiles,
        "source-layer": "landuse",
        filter: ["in", "class", "park", "grass", "cemetery", "pitch"],
        paint: { "fill-color": STREET_PARK_COLOR, "fill-opacity": 0 },
        minzoom: 11,
      },
      {
        id: MAPLIBRE_LAYER_IDS.river,
        type: "line",
        source: MAPLIBRE_SOURCE_IDS.openmaptiles,
        "source-layer": "waterway",
        paint: {
          "line-color": STREET_WATER_COLOR,
          "line-width": zoomWidth([
            [8, 0.6],
            [14, 1.6],
            [16, 2.6],
          ]),
          "line-opacity": 0,
        },
        minzoom: 11,
      },
      {
        id: MAPLIBRE_LAYER_IDS.roadPath,
        type: "line",
        source: MAPLIBRE_SOURCE_IDS.openmaptiles,
        "source-layer": "transportation",
        filter: ["in", "class", "path", "track"],
        paint: {
          "line-color": STREET_PATH_COLOR,
          "line-width": zoomWidth([
            [13, 0.5],
            [16, 1.2],
          ]),
          "line-opacity": 0,
        },
        minzoom: 13,
      },
      lineLayer(
        MAPLIBRE_LAYER_IDS.roadMinorCase,
        ["in", "class", "minor", "service", "street"],
        {
          "line-color": STREET_ROAD_MINOR_CASE,
          "line-width": zoomWidth([
            [12, 1.4],
            [15, 3.2],
            [17, 6.2],
          ]),
          "line-opacity": 0,
        },
        12,
      ),
      lineLayer(
        MAPLIBRE_LAYER_IDS.roadMinor,
        ["in", "class", "minor", "service", "street"],
        {
          "line-color": STREET_ROAD_MINOR_COLOR,
          "line-width": zoomWidth([
            [12, 0.7],
            [15, 2.1],
            [17, 4.6],
          ]),
          "line-opacity": 0,
        },
        12,
      ),
      lineLayer(
        MAPLIBRE_LAYER_IDS.roadMajorCase,
        ["in", "class", "primary", "secondary", "tertiary", "trunk"],
        {
          "line-color": STREET_ROAD_MAJOR_CASE,
          "line-width": zoomWidth([
            [11, 1.8],
            [14, 4.2],
            [17, 8],
          ]),
          "line-opacity": 0,
        },
        11,
      ),
      lineLayer(
        MAPLIBRE_LAYER_IDS.roadMajor,
        ["in", "class", "primary", "secondary", "tertiary", "trunk"],
        {
          "line-color": STREET_ROAD_MAJOR_COLOR,
          "line-width": zoomWidth([
            [11, 1.1],
            [14, 2.8],
            [17, 5.6],
          ]),
          "line-opacity": 0,
        },
        11,
      ),
      lineLayer(
        MAPLIBRE_LAYER_IDS.roadMotorwayCase,
        ["==", "class", "motorway"],
        {
          "line-color": STREET_MOTORWAY_CASE,
          "line-width": zoomWidth([
            [11, 2.2],
            [14, 4.8],
            [17, 9],
          ]),
          "line-opacity": 0,
        },
        11,
      ),
      lineLayer(
        MAPLIBRE_LAYER_IDS.roadMotorway,
        ["==", "class", "motorway"],
        {
          "line-color": STREET_MOTORWAY_COLOR,
          "line-width": zoomWidth([
            [11, 1.3],
            [14, 3.2],
            [17, 6.4],
          ]),
          "line-opacity": 0,
        },
        11,
      ),
      {
        id: MAPLIBRE_LAYER_IDS.building,
        type: "fill",
        source: MAPLIBRE_SOURCE_IDS.openmaptiles,
        "source-layer": "building",
        paint: { "fill-color": STREET_BUILDING_COLOR, "fill-opacity": 0 },
        minzoom: 14,
      },
      {
        id: MAPLIBRE_LAYER_IDS.coast,
        type: "line",
        source: MAPLIBRE_SOURCE_IDS.japanLand,
        paint: {
          "line-color": MAP_COAST_COLOR,
          "line-width": zoomWidth([
            [4, 0.45],
            [8, 0.7],
            [12, 1.05],
            [16, 1.4],
          ]),
          "line-opacity": 1,
        },
        layout: { "line-join": "round", "line-cap": "round" },
      },
      {
        id: MAPLIBRE_LAYER_IDS.internalMacro,
        type: "line",
        source: MAPLIBRE_SOURCE_IDS.heatMacro,
        filter: ["==", ["get", "role"], "stroke"],
        paint: {
          "line-color": MAP_INTERNAL_MACRO_LINE_COLOR,
          "line-width": adminLineWidthExpression(ADMIN_BORDER_MACRO_WIDTH_STOPS),
          "line-opacity": 1,
        },
        layout: { "line-join": "round", "line-cap": "round" },
      },
      {
        id: MAPLIBRE_LAYER_IDS.internalPrefecture,
        type: "line",
        source: MAPLIBRE_SOURCE_IDS.heatPrefecture,
        filter: ["==", ["get", "role"], "stroke"],
        paint: {
          "line-color": MAP_INTERNAL_LINE_COLOR,
          "line-width": adminLineWidthExpression(ADMIN_BORDER_PREFECTURE_WIDTH_STOPS),
          "line-opacity": 0,
        },
        layout: { "line-join": "round", "line-cap": "round" },
      },
      {
        id: MAPLIBRE_LAYER_IDS.internalMunicipality,
        type: "line",
        source: MAPLIBRE_SOURCE_IDS.heat,
        filter: ["==", ["get", "role"], "stroke"],
        paint: {
          "line-color": MAP_INTERNAL_MUNICIPALITY_LINE_COLOR,
          "line-width": adminLineWidthExpression(ADMIN_BORDER_MUNICIPALITY_WIDTH_STOPS),
          "line-dasharray": ADMIN_BORDER_MUNICIPALITY_DASHARRAY,
          "line-opacity": 0,
        },
        layout: { "line-join": "round", "line-cap": "butt" },
      },
      {
        id: MAPLIBRE_LAYER_IDS.roadLabel,
        type: "symbol",
        source: MAPLIBRE_SOURCE_IDS.openmaptiles,
        "source-layer": "transportation_name",
        minzoom: 13,
        layout: {
          "symbol-placement": "line",
          "text-field": ["coalesce", ["get", "name:ja"], ["get", "name:en"], ["get", "name"]],
          "text-font": ["Noto Sans Regular"],
          "text-size": 11,
          "text-padding": 2,
        },
        paint: {
          "text-color": STREET_LABEL_COLOR,
          "text-halo-color": STREET_LABEL_HALO,
          "text-halo-width": 1.4,
          "text-opacity": 0,
        },
      },
      {
        id: MAPLIBRE_LAYER_IDS.placeLabel,
        type: "symbol",
        source: MAPLIBRE_SOURCE_IDS.openmaptiles,
        "source-layer": "place",
        minzoom: 12,
        filter: ["in", "class", "suburb", "neighbourhood", "quarter"],
        layout: {
          "text-field": ["coalesce", ["get", "name:ja"], ["get", "name:en"], ["get", "name"]],
          "text-font": ["Noto Sans Regular"],
          "text-size": 12,
          "text-padding": 4,
        },
        paint: {
          "text-color": STREET_LABEL_COLOR,
          "text-halo-color": STREET_LABEL_HALO,
          "text-halo-width": 1.5,
          "text-opacity": 0,
        },
      },
      {
        id: MAPLIBRE_LAYER_IDS.areaLabel,
        type: "symbol",
        source: MAPLIBRE_SOURCE_IDS.labels,
        layout: {
          "text-field": ["get", "text"],
          "text-font": ["Noto Sans Regular"],
          "text-size": ["coalesce", ["get", "fontSize"], 12],
          "text-padding": 10,
          "text-allow-overlap": false,
          "text-ignore-placement": false,
          "symbol-sort-key": ["-", ["coalesce", ["get", "priority"], 0]],
        },
        paint: {
          "text-color": MAP_LABEL_COLOR,
          "text-halo-color": MAP_LABEL_HALO,
          "text-halo-width": 1.35,
          "text-opacity": ["coalesce", ["get", "opacity"], 1],
        },
      },
      {
        id: MAPLIBRE_LAYER_IDS.dotsHalo,
        type: "circle",
        source: MAPLIBRE_SOURCE_IDS.dots,
        paint: {
          "circle-color": CLUSTER_DOT_HALO_COLOR,
          "circle-opacity": 0,
          "circle-blur": 0.65,
          "circle-radius": [
            "case",
            ["has", "point_count"],
            [
              "interpolate",
              ["linear"],
              ["get", "point_count"],
              2,
              PIN_CLUSTER_RADIUS_MIN + 3,
              40,
              PIN_CLUSTER_RADIUS_MAX + 3,
            ],
            PIN_DOT_RADIUS + 3,
          ],
          "circle-stroke-width": 0,
          "circle-pitch-alignment": "map",
        },
      },
      {
        id: MAPLIBRE_LAYER_IDS.dots,
        type: "circle",
        source: MAPLIBRE_SOURCE_IDS.dots,
        paint: {
          "circle-color": CLUSTER_DOT_COLOR,
          "circle-opacity": PIN_DOT_FILL_OPACITY,
          "circle-radius": [
            "case",
            ["has", "point_count"],
            [
              "interpolate",
              ["linear"],
              ["get", "point_count"],
              2,
              PIN_CLUSTER_RADIUS_MIN,
              40,
              PIN_CLUSTER_RADIUS_MAX,
            ],
            PIN_DOT_RADIUS,
          ],
          "circle-stroke-width": 0,
          "circle-pitch-alignment": "map",
        },
      },
      {
        id: MAPLIBRE_LAYER_IDS.icons,
        type: "symbol",
        source: MAPLIBRE_SOURCE_IDS.icons,
        layout: {
          "icon-image": ["get", "icon"],
          "icon-size": ["case", ["==", ["get", "selected"], true], 1.1, 1],
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
          "text-allow-overlap": true,
          "text-ignore-placement": true,
          "symbol-sort-key": ["case", ["==", ["get", "selected"], true], 1, 0],
        },
        paint: {
          "icon-opacity": 0,
        },
      },
      {
        id: MAPLIBRE_LAYER_IDS.user,
        type: "circle",
        source: MAPLIBRE_SOURCE_IDS.user,
        paint: {
          "circle-color": "#0ea5e9",
          "circle-radius": 6,
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 2,
          "circle-opacity": 1,
          "circle-stroke-opacity": 1,
          "circle-pitch-alignment": "map",
        },
      },
    ],
  };
}

export function japanLngLatMaxBounds(): [[number, number], [number, number]] {
  const [[south, west], [north, east]] = japanMaxBounds();
  return [
    [west, south],
    [east, north],
  ];
}

/** Viewport-sized pan box so tall phones are not zoomed in by maxBounds. */
export function japanLngLatMaxBoundsForSize(
  width: number,
  height: number,
): [[number, number], [number, number]] {
  const [[south, west], [north, east]] = japanMaxBoundsForViewport(
    Math.max(2, width),
    Math.max(2, height),
    MAPLIBRE_WORLD_PX,
  );
  return [
    [west, south],
    [east, north],
  ];
}

export function minZoomForSize(width: number, height: number): number {
  return japanFillZoom(Math.max(2, width), Math.max(2, height), JAPAN_MIN_FILL, MAPLIBRE_WORLD_PX);
}

export function cameraFromView(
  view: MapRegionView,
  width: number,
  height: number,
): { center: [number, number]; zoom: number } {
  const lngDelta = Math.max(view.longitudeDelta, 1e-6);
  const zoom = Math.log2((360 * Math.max(2, width)) / (lngDelta * MAPLIBRE_WORLD_PX));
  return {
    center: [view.longitude, view.latitude],
    zoom: Math.max(minZoomForSize(width, height), Math.min(MAP_MAX_ZOOM, zoom)),
  };
}

export function viewFromBounds(args: {
  latitude: number;
  longitude: number;
  north: number;
  south: number;
  east: number;
  west: number;
}): MapRegionView {
  return {
    latitude: args.latitude,
    longitude: args.longitude,
    latitudeDelta: Math.max(1e-6, args.north - args.south),
    longitudeDelta: Math.max(1e-6, args.east - args.west),
  };
}

export function nationalCamera(width: number, height: number): {
  center: [number, number];
  zoom: number;
} {
  const cam = japanFitCamera(Math.max(2, width), Math.max(2, height), MAPLIBRE_WORLD_PX);
  return {
    center: [cam.center.longitude, cam.center.latitude],
    zoom: cam.zoom,
  };
}

export type StreetHeatPaintOp = {
  layer: string;
  property: string;
  value: unknown;
};

/**
 * Numeric opacities for the live heat sheet. Region / prefecture /
 * municipality fills stay in the GPU; zoom only changes these numbers.
 */
export function sheetPaintOps(heat: HeatCellLayer, street: boolean): StreetHeatPaintOp[] {
  const roads = street ? 1 : 0;
  const dots = !street && heat === "municipality" ? PIN_DOT_FILL_OPACITY : 0;
  const dotsHalo = !street && heat === "municipality" ? CLUSTER_DOT_HALO_OPACITY : 0;
  const icons = street ? 1 : 0;
  const macro = !street && heat === "macro" ? 1 : 0;
  const pref = !street && heat === "prefecture" ? 1 : 0;
  const muni = !street && heat === "municipality" ? 1 : 0;
  return [
    {
      layer: MAPLIBRE_LAYER_IDS.background,
      property: "background-color",
      value: street ? STREET_SEA_COLOR : MAP_SEA_COLOR,
    },
    {
      layer: MAPLIBRE_LAYER_IDS.water,
      property: "fill-color",
      value: street ? STREET_WATER_COLOR : MAP_SEA_COLOR,
    },
    { layer: MAPLIBRE_LAYER_IDS.water, property: "fill-opacity", value: street ? 1 : 0 },
    {
      layer: MAPLIBRE_LAYER_IDS.japanLand,
      property: "fill-color",
      value: street ? STREET_LAND_COLOR : MAP_LAND_COLOR,
    },
    { layer: MAPLIBRE_LAYER_IDS.coast, property: "line-opacity", value: 0 },
    { layer: MAPLIBRE_LAYER_IDS.heatMacro, property: "fill-opacity", value: macro },
    { layer: MAPLIBRE_LAYER_IDS.heatPrefecture, property: "fill-opacity", value: pref },
    { layer: MAPLIBRE_LAYER_IDS.heatFill, property: "fill-opacity", value: muni },
    {
      layer: MAPLIBRE_LAYER_IDS.internalMacro,
      property: "line-opacity",
      value: adminMacroLineOpacity(heat, street),
    },
    {
      layer: MAPLIBRE_LAYER_IDS.internalPrefecture,
      property: "line-opacity",
      value: adminPrefectureLineOpacity(heat, street),
    },
    {
      layer: MAPLIBRE_LAYER_IDS.internalMunicipality,
      property: "line-opacity",
      value: adminMunicipalityLineOpacity(heat, street),
    },
    { layer: MAPLIBRE_LAYER_IDS.dotsHalo, property: "circle-opacity", value: dotsHalo },
    { layer: MAPLIBRE_LAYER_IDS.dots, property: "circle-opacity", value: dots },
    { layer: MAPLIBRE_LAYER_IDS.icons, property: "icon-opacity", value: icons },
    { layer: MAPLIBRE_LAYER_IDS.areaLabel, property: "text-opacity", value: street ? 0 : 1 },
    { layer: MAPLIBRE_LAYER_IDS.park, property: "fill-opacity", value: street ? 1 : 0 },
    { layer: MAPLIBRE_LAYER_IDS.river, property: "line-opacity", value: roads },
    { layer: MAPLIBRE_LAYER_IDS.roadPath, property: "line-opacity", value: roads },
    { layer: MAPLIBRE_LAYER_IDS.roadMinorCase, property: "line-opacity", value: roads },
    { layer: MAPLIBRE_LAYER_IDS.roadMinor, property: "line-opacity", value: roads },
    { layer: MAPLIBRE_LAYER_IDS.roadMajorCase, property: "line-opacity", value: roads },
    { layer: MAPLIBRE_LAYER_IDS.roadMajor, property: "line-opacity", value: roads },
    { layer: MAPLIBRE_LAYER_IDS.roadMotorwayCase, property: "line-opacity", value: roads },
    { layer: MAPLIBRE_LAYER_IDS.roadMotorway, property: "line-opacity", value: roads },
    { layer: MAPLIBRE_LAYER_IDS.building, property: "fill-opacity", value: street ? 0.92 : 0 },
    { layer: MAPLIBRE_LAYER_IDS.roadLabel, property: "text-opacity", value: roads },
    { layer: MAPLIBRE_LAYER_IDS.placeLabel, property: "text-opacity", value: roads },
  ];
}

/** Street on/off against the national (macro) sheet — boot / instant Japan reset. */
export function streetHeatPaintOps(street: boolean): StreetHeatPaintOp[] {
  return sheetPaintOps(street ? "municipality" : "macro", street);
}

export const MAPLIBRE_HOST_CSS =
  ".maplibregl-map{position:absolute;inset:0;width:100%;height:100%;overflow:hidden;background:" +
  MAP_SEA_COLOR +
  ";}" +
  ".maplibregl-canvas-container,.maplibregl-canvas{position:absolute;left:0;top:0;width:100%!important;height:100%!important;}" +
  ".maplibregl-control-container{display:none!important;}" +
  ".maplibregl-ctrl,.maplibregl-ctrl-attrib,.maplibregl-ctrl-logo{display:none!important;}";
