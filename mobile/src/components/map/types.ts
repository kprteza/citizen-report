import type { IssueType } from "../../domain/issueTypes";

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
  /** Marker color (per report type). Hex on iOS; Android uses named pin colors. */
  color: string;
}

export interface HeatCellView {
  id: string;
  layer: "macro" | "prefecture" | "municipality";
  count: number;
  color: string;
}

export interface ReportMapProps {
  view: MapRegionView;
  /** Scope center/zoom — used when the user picks a region tab. */
  recenterView?: MapRegionView;
  /** When set, map fits to these coordinates on scope change (tighter than deltas alone). */
  fitCoordinates?: { latitude: number; longitude: number }[];
  markers: MapMarker[];
  heatCells?: HeatCellView[];
  showPins: boolean;
  showHeatLabels?: boolean;
  onViewChange?: (view: MapRegionView) => void;
  /** Recenters the map when the scope tab changes (not on layer filter). */
  scopeKey?: string;
}

/** Approximate Leaflet zoom level for a given longitude span. */
export function zoomForDelta(longitudeDelta: number): number {
  return Math.max(3, Math.min(16, Math.round(Math.log2(360 / longitudeDelta))));
}
