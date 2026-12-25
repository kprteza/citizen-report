import {
  CLUSTER_DOT_COLOR,
  DARK_TILE_LAND_COLOR,
  PIN_DOT_FILL_OPACITY,
  STREET_CROSSFADE_MS,
} from "./basemap";
import { HEAT_BORDER_COLOR, HEAT_FILL_OPACITY } from "./heatFillStyle";
import { japanFillZoom, japanFitCenter, japanMaxBounds, JAPAN_MIN_FILL } from "./lock";
import type { MapRegionView } from "./mapView";

/** OpenFreeMap Tokyo CDN — OpenMapTiles vector tiles, no key. */
export const OPENFREEMAP_TILEJSON_URL = "https://tiles.openfreemap.org/planet";
export const OPENFREEMAP_GLYPHS_URL = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";
export const OPENFREEMAP_ATTRIBUTION =
  '© <a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>';

export const MAP_SEA_COLOR = "#0c121f";
export const MAP_LAND_COLOR = DARK_TILE_LAND_COLOR;
export const MAP_LAND_CHARCOAL = "#1d2230";
export const MAP_COAST_COLOR = "rgba(232, 238, 247, 0.58)";
export const MAP_INTERNAL_LINE_COLOR = HEAT_BORDER_COLOR;
export const MAP_LABEL_COLOR = "#e8eef7";
export const MAP_LABEL_HALO = "rgba(11, 18, 32, 0.92)";
export const MAP_MAX_ZOOM = 18;
export { STREET_CROSSFADE_MS, JAPAN_MIN_FILL };

const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

export const MAPLIBRE_SOURCE_IDS = {
  openmaptiles: "openmaptiles",
  japanLand: "cr-japan-land",
  heat: "cr-heat",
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
  coast: "cr-coast",
  internal: "cr-internal-line",
  park: "cr-street-park",
  river: "cr-street-river",
  roadPath: "cr-street-path",
  roadMinor: "cr-street-minor",
  roadMajor: "cr-street-major",
  roadMotorway: "cr-street-motorway",
  building: "cr-street-building",
  roadLabel: "cr-street-road-label",
  placeLabel: "cr-street-place-label",
  areaLabel: "cr-area-label",
  dots: "cr-dots",
  icons: "cr-icons",
  user: "cr-user",
} as const;

export const STREET_LAYER_IDS = [
  MAPLIBRE_LAYER_IDS.park,
  MAPLIBRE_LAYER_IDS.river,
  MAPLIBRE_LAYER_IDS.roadPath,
  MAPLIBRE_LAYER_IDS.roadMinor,
  MAPLIBRE_LAYER_IDS.roadMajor,
  MAPLIBRE_LAYER_IDS.roadMotorway,
  MAPLIBRE_LAYER_IDS.building,
  MAPLIBRE_LAYER_IDS.roadLabel,
  MAPLIBRE_LAYER_IDS.placeLabel,
] as const;

export const HEAT_LAYER_IDS = [
  MAPLIBRE_LAYER_IDS.heatFill,
  MAPLIBRE_LAYER_IDS.internal,
  MAPLIBRE_LAYER_IDS.areaLabel,
] as const;

function zoomWidth(stops: [number, number][]): unknown {
  const expr: unknown[] = ["interpolate", ["linear"], ["zoom"]];
  for (const [z, w] of stops) expr.push(z, w);
  return expr;
}

/** MapLibre style: dark Japan heatmap + colorful street layers in one GPU scene. */
export function buildCitizenMapStyle(): Record<string, unknown> {
  return {
    version: 8,
    name: "citizen-report-japan",
    glyphs: OPENFREEMAP_GLYPHS_URL,
    sources: {
      [MAPLIBRE_SOURCE_IDS.openmaptiles]: {
        type: "vector",
        url: OPENFREEMAP_TILEJSON_URL,
        attribution: OPENFREEMAP_ATTRIBUTION,
        maxzoom: 14,
      },
      [MAPLIBRE_SOURCE_IDS.japanLand]: { type: "geojson", data: EMPTY },
      [MAPLIBRE_SOURCE_IDS.heat]: { type: "geojson", data: EMPTY, promoteId: "id" },
      [MAPLIBRE_SOURCE_IDS.labels]: { type: "geojson", data: EMPTY },
      [MAPLIBRE_SOURCE_IDS.dots]: { type: "geojson", data: EMPTY },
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
        paint: { "fill-color": MAP_SEA_COLOR },
      },
      {
        id: MAPLIBRE_LAYER_IDS.japanLand,
        type: "fill",
        source: MAPLIBRE_SOURCE_IDS.japanLand,
        paint: { "fill-color": MAP_LAND_COLOR, "fill-opacity": 1 },
      },
      {
        id: MAPLIBRE_LAYER_IDS.heatFill,
        type: "fill",
        source: MAPLIBRE_SOURCE_IDS.heat,
        paint: {
          "fill-color": ["coalesce", ["get", "color"], MAP_LAND_CHARCOAL],
          "fill-opacity": ["coalesce", ["get", "fillOpacity"], HEAT_FILL_OPACITY],
        },
      },
      {
        id: MAPLIBRE_LAYER_IDS.park,
        type: "fill",
        source: MAPLIBRE_SOURCE_IDS.openmaptiles,
        "source-layer": "landuse",
        filter: ["in", "class", "park", "grass", "cemetery", "pitch"],
        paint: { "fill-color": "#2d4a3e", "fill-opacity": 0 },
        minzoom: 11,
      },
      {
        id: MAPLIBRE_LAYER_IDS.river,
        type: "line",
        source: MAPLIBRE_SOURCE_IDS.openmaptiles,
        "source-layer": "waterway",
        paint: {
          "line-color": "#3a6a8a",
          "line-width": zoomWidth([
            [8, 0.4],
            [14, 1.2],
            [16, 2.2],
          ]),
          "line-opacity": 0,
        },
        minzoom: 10,
      },
      {
        id: MAPLIBRE_LAYER_IDS.roadPath,
        type: "line",
        source: MAPLIBRE_SOURCE_IDS.openmaptiles,
        "source-layer": "transportation",
        filter: ["in", "class", "path", "track"],
        paint: {
          "line-color": "#8a9a7a",
          "line-width": zoomWidth([
            [13, 0.4],
            [16, 1.1],
          ]),
          "line-opacity": 0,
        },
        minzoom: 13,
      },
      {
        id: MAPLIBRE_LAYER_IDS.roadMinor,
        type: "line",
        source: MAPLIBRE_SOURCE_IDS.openmaptiles,
        "source-layer": "transportation",
        filter: ["in", "class", "minor", "service", "street"],
        paint: {
          "line-color": "#d9cbb0",
          "line-width": zoomWidth([
            [12, 0.5],
            [15, 1.4],
            [17, 3.2],
          ]),
          "line-opacity": 0,
        },
        minzoom: 12,
      },
      {
        id: MAPLIBRE_LAYER_IDS.roadMajor,
        type: "line",
        source: MAPLIBRE_SOURCE_IDS.openmaptiles,
        "source-layer": "transportation",
        filter: ["in", "class", "primary", "secondary", "tertiary", "trunk"],
        paint: {
          "line-color": "#e8d5a3",
          "line-width": zoomWidth([
            [8, 0.8],
            [12, 1.6],
            [16, 4],
          ]),
          "line-opacity": 0,
        },
        minzoom: 8,
      },
      {
        id: MAPLIBRE_LAYER_IDS.roadMotorway,
        type: "line",
        source: MAPLIBRE_SOURCE_IDS.openmaptiles,
        "source-layer": "transportation",
        filter: ["==", "class", "motorway"],
        paint: {
          "line-color": "#e8a87c",
          "line-width": zoomWidth([
            [6, 1],
            [10, 1.8],
            [14, 3.4],
            [17, 5],
          ]),
          "line-opacity": 0,
        },
        minzoom: 6,
      },
      {
        id: MAPLIBRE_LAYER_IDS.building,
        type: "fill",
        source: MAPLIBRE_SOURCE_IDS.openmaptiles,
        "source-layer": "building",
        paint: { "fill-color": "#3a414f", "fill-opacity": 0 },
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
        id: MAPLIBRE_LAYER_IDS.internal,
        type: "line",
        source: MAPLIBRE_SOURCE_IDS.heat,
        paint: {
          "line-color": MAP_INTERNAL_LINE_COLOR,
          "line-width": zoomWidth([
            [5, 0.45],
            [9, 0.65],
            [13, 0.85],
          ]),
          "line-dasharray": [1.6, 1.8],
          "line-opacity": 1,
        },
        layout: { "line-join": "round", "line-cap": "round" },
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
          "text-color": "#3f3a32",
          "text-halo-color": "rgba(255,252,245,0.86)",
          "text-halo-width": 1.2,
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
          "text-color": "#f4efe6",
          "text-halo-color": MAP_LABEL_HALO,
          "text-halo-width": 1.1,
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
        id: MAPLIBRE_LAYER_IDS.dots,
        type: "circle",
        source: MAPLIBRE_SOURCE_IDS.dots,
        paint: {
          "circle-color": CLUSTER_DOT_COLOR,
          "circle-opacity": PIN_DOT_FILL_OPACITY,
          "circle-radius": ["coalesce", ["get", "radius"], 5.5],
          "circle-stroke-width": 0,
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
        },
      },
      {
        id: MAPLIBRE_LAYER_IDS.user,
        type: "circle",
        source: MAPLIBRE_SOURCE_IDS.user,
        paint: {
          "circle-color": "#0ea5e9",
          "circle-radius": 5,
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 1.5,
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

export function minZoomForSize(width: number, height: number): number {
  return japanFillZoom(Math.max(2, width), Math.max(2, height));
}

export function cameraFromView(
  view: MapRegionView,
  width: number,
  height: number,
): { center: [number, number]; zoom: number } {
  const lngDelta = Math.max(view.longitudeDelta, 1e-6);
  const zoom = Math.log2((360 * Math.max(2, width)) / (lngDelta * 256));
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
  const center = japanFitCenter();
  return {
    center: [center.longitude, center.latitude],
    zoom: minZoomForSize(width, height),
  };
}

const HEAT_FILL_OPACITY_EXPR = ["coalesce", ["get", "fillOpacity"], HEAT_FILL_OPACITY];
const LABEL_OPACITY_EXPR = ["coalesce", ["get", "opacity"], 1];

export type StreetHeatPaintOp = {
  layer: string;
  property: string;
  value: unknown;
};

/** Paint updates that crossfade heat ↔ street in one GPU scene. */
export function streetHeatPaintOps(street: boolean): StreetHeatPaintOp[] {
  const heat = street ? 0 : 1;
  const roads = street ? 1 : 0;
  return [
    { layer: MAPLIBRE_LAYER_IDS.heatFill, property: "fill-opacity", value: street ? 0 : HEAT_FILL_OPACITY_EXPR },
    { layer: MAPLIBRE_LAYER_IDS.internal, property: "line-opacity", value: heat },
    { layer: MAPLIBRE_LAYER_IDS.areaLabel, property: "text-opacity", value: street ? 0 : LABEL_OPACITY_EXPR },
    { layer: MAPLIBRE_LAYER_IDS.park, property: "fill-opacity", value: street ? 0.42 : 0 },
    { layer: MAPLIBRE_LAYER_IDS.river, property: "line-opacity", value: roads },
    { layer: MAPLIBRE_LAYER_IDS.roadPath, property: "line-opacity", value: roads },
    { layer: MAPLIBRE_LAYER_IDS.roadMinor, property: "line-opacity", value: roads },
    { layer: MAPLIBRE_LAYER_IDS.roadMajor, property: "line-opacity", value: roads },
    { layer: MAPLIBRE_LAYER_IDS.roadMotorway, property: "line-opacity", value: roads },
    { layer: MAPLIBRE_LAYER_IDS.building, property: "fill-opacity", value: street ? 0.55 : 0 },
    { layer: MAPLIBRE_LAYER_IDS.roadLabel, property: "text-opacity", value: roads },
    { layer: MAPLIBRE_LAYER_IDS.placeLabel, property: "text-opacity", value: roads },
  ];
}

export const MAPLIBRE_HOST_CSS =
  ".maplibregl-map{position:absolute;inset:0;width:100%;height:100%;overflow:hidden;background:" +
  MAP_SEA_COLOR +
  ";}" +
  ".maplibregl-canvas-container,.maplibregl-canvas{position:absolute;left:0;top:0;width:100%!important;height:100%!important;}" +
  ".maplibregl-control-container{position:absolute;inset:0;pointer-events:none;}" +
  ".maplibregl-ctrl-bottom-right,.maplibregl-ctrl-bottom-left{pointer-events:auto;}" +
  ".maplibregl-ctrl-logo,.maplibregl-ctrl-attrib-button{display:none!important;}" +
  ".maplibregl-ctrl-top-left,.maplibregl-ctrl-top-right{display:none!important;}" +
  ".maplibregl-ctrl-bottom-left{display:none!important;}" +
  ".maplibregl-ctrl-attrib{background:rgba(15,23,42,0.72)!important;color:#e2e8f0;font-size:9px;max-width:150px;}" +
  ".maplibregl-ctrl-attrib a{color:#93c5fd;}" +
  ".maplibregl-ctrl-bottom-right{position:absolute;right:8px;bottom:52px;pointer-events:auto;}";
