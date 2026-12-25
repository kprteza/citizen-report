import type { MapEngine } from "../../../../packages/map/src/mapEngine";
import type { IssueType } from "../../domain/issueTypes";
import type { HeatTierCrossfade } from "./heatCrossfade";

export interface MapRegionView {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
}

export interface MapMarker {
  id: string;
  issueType: IssueType;
  latitude: number;
  longitude: number;
  /** Marker color (per report type). */
  color: string;
  /** Ionicons icon name for the issue type. */
  icon: string;
  note?: string | null;
  observedAt?: string;
}

export interface HeatCellView {
  id: string;
  layer: "macro" | "prefecture" | "municipality";
  count: number;
  color: string;
}

/** Nationwide heat polygons for every zoom tier, kept in the MapLibre GPU. */
export interface HeatBank {
  macro: HeatCellView[];
  prefecture: HeatCellView[];
  municipality: HeatCellView[];
}

export interface MapFocusTarget {
  view: MapRegionView;
  /** Monotonic key so repeated taps on the same target still animate. */
  key: number;
  /** Optional boundary fit (e.g. municipality scope tab). */
  fitCoordinates?: { latitude: number; longitude: number }[];
  /** Jump with setView (no fly) and drop street tiles before the first paint. */
  instant?: boolean;
}

export interface ReportMapProps {
  view: MapRegionView;
  /** Live camera for border LOD (defaults to {@link view}). Use non-deferred view during pinch. */
  lodView?: MapRegionView;
  /** Scope center/zoom — used when the user picks a region tab. */
  recenterView?: MapRegionView;
  /** When set, map fits to these coordinates on scope change (tighter than deltas alone). */
  fitCoordinates?: { latitude: number; longitude: number }[];
  /** One-shot smooth fly-to target (e.g. tap-to-drill-down on a heat region). */
  focusTarget?: MapFocusTarget | null;
  markers: MapMarker[];
  heatCells?: HeatCellView[];
  /** Cached region + prefecture + municipality fills. MapLibre fades these on zoom. */
  heatBank?: HeatBank;
  /** 0–1 fade of heat fills after nationwide counts arrive. 1 if cached. */
  heatFillReveal?: number;
  /** When set, drives heat geometry/strokes instead of inferring from {@link heatCells}. */
  heatTier?: HeatCellView["layer"];
  /** Outgoing heat layer while crossfading after a tier change. */
  heatCrossfade?: HeatTierCrossfade | null;
  showPins: boolean;
  /** Raster street layer. Independent of {@link showPins} so municipality heat can keep overlay dots. */
  showStreetTiles?: boolean;
  showHeatLabels?: boolean;
  /** Enables street, station, and neighborhood labels when zoomed into city/pin levels. */
  selectedMarkerId?: string | null;
  onSelectMarker?: (marker: MapMarker | null) => void;
  onSelectCell?: (cell: HeatCellView) => void;
  onSelectCluster?: (expansionView: MapRegionView) => void;
  onGestureStateChange?: (active: boolean) => void;
  onViewChange?: (view: MapRegionView) => void;
  /** Recenters the map when the scope tab changes (not on layer filter). */
  scopeKey?: string;
  /**
   * One zoom-level step around the current center. `delta` is +1 or -1.
   * The same step is used for the on-screen buttons on web and native.
   */
  zoomCommand?: { key: number; delta: number } | null;
  /** Device location to draw as a dot. Null hides it. The map does not follow it. */
  userLocation?: { latitude: number; longitude: number } | null;
  /** `ja` shows Japanese area names. Anything else uses English. */
  locale?: string;
  /**
   * Renderer strategy. Default is MapLibre; `"leaflet"` forces the raster
   * engine. MapLibre also falls back to Leaflet when WebGL is unavailable.
   */
  engine?: MapEngine;
}

/** Button zoom moves exactly one Leaflet level. Pinch stays continuous. */
export const MAP_ZOOM_BUTTON_DELTA = 1;

/** Leaflet zoom for a longitude span (fractional — smoother than integer steps). */
export function zoomForDelta(longitudeDelta: number): number {
  const delta = Math.max(longitudeDelta, 0.0008);
  return Math.max(3, Math.min(18, Math.log2(360 / delta)));
}
