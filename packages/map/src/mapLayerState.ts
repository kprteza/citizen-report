import type { HeatCellLayer } from "./mapDensity";
import { resolveMapTier } from "./mapTier";
import type { MapRegionView } from "./mapView";

/**
 * One sheet for the Leaflet stack. Heat canvas, Dark Gray tiles, street pane,
 * overlay dots, and issue icons all follow this — never a mix of leftover
 * flags from a previous pinch.
 */
export interface MapLayerState {
  /** Heat LOD for fills/labels. Ignored visually while {@link street} is on. */
  heat: HeatCellLayer;
  /** Street raster + issue icons. Same as `resolveMapTier().pins`. */
  street: boolean;
  /** Municipality overlay dots or street icons — markers are clustered. */
  overlayMarkers: boolean;
  /** Greyish-purple municipality dots (not street icons). */
  overlayDots: boolean;
  /** Street-tier issue icons. */
  issueIcons: boolean;
  /** High-res heat canvas is visible (fades out on the street sheet). */
  heatCanvas: boolean;
  /** Persistent national heatmap under the high-res canvas. Always on. */
  backdrop: true;
  heatOpacity: 0 | 1;
  streetOpacity: 0 | 1;
}

/** Pure camera → sheet. Same (bounds, zoom) always yields the same stack. */
export function mapLayerState(view: MapRegionView): MapLayerState {
  const tier = resolveMapTier({ heat: "macro", pins: false }, view);
  const street = tier.pins;
  const overlayMarkers = tier.heat === "municipality";
  return {
    heat: tier.heat,
    street,
    overlayMarkers,
    overlayDots: overlayMarkers && !street,
    issueIcons: street,
    heatCanvas: !street,
    backdrop: true,
    heatOpacity: street ? 0 : 1,
    streetOpacity: street ? 1 : 0,
  };
}
