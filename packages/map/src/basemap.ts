/**
 * Leaflet strategy street rasters. MapLibre uses OpenFreeMap vector tiles
 * (`OPENFREEMAP_TILEJSON_URL`) instead of this URL.
 *
 * ESRI World Street Map is a global CDN raster (~70ms/tile from Japan), no
 * API key, no watermark, colorful streets/parks/water, and it lives in the
 * same Leaflet tile level as the heat canvas.
 */
export const STREET_TILE_URL =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}";
/**
 * Leaflet dark basemap under the translucent heat overlay. CARTO Dark Matter
 * (`dark_all`) returns a 2 KB "API key required" watermark from Japan.
 * ESRI Dark Gray Canvas is the same CDN as the street sheet (~60ms, no key).
 */
export const DARK_TILE_URL =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}";
/**
 * World_Dark_Gray_Base Honshu land at municipality tile zoom (z11 inland Aichi).
 * Low-zoom sheets sample lighter (~#3f3f41) and some adjacent z11 tiles are a
 * washed urban gray (~#48484a); compositing uses this rural land RGB so an
 * unloaded tile, a loaded tile, and the heat overlay share one luminance.
 */
export const DARK_TILE_LAND_COLOR = "#232227";
export const DARK_TILE_ATTRIBUTION = "Tiles © Esri — Esri, HERE, Garmin, FAO, NOAA, USGS";
export const DARK_TILE_CLASS = "cr-dark-tiles";
export const STREET_TILE_CLASS = "cr-street-tiles";
/** Labels ship in the street tiles — no second reference layer. */
export const STREET_LABEL_TILE_URL = STREET_TILE_URL;
export const STREET_TILE_SUBDOMAINS = "";
export const STREET_TILE_ATTRIBUTION =
  "Tiles © Esri — Esri, DeLorme, NAVTEQ, USGS, Intermap, iPC, NRCAN, Esri Japan, METI, TomTom";
export const STREET_TILE_MAX_NATIVE_ZOOM = 19;
export const STREET_TILE_MAX_ZOOM = 18;
/** Enough to pan without a hole; not enough to flood the CDN. */
export const STREET_TILE_KEEP_BUFFER = 3;
/** Extra parent tiles so zoom-out still has a cached lower-zoom sheet. */
export const DARK_TILE_KEEP_BUFFER = 4;
/** Load tiles during pan (async) so keepBuffer gaps fill without waiting for gesture end. */
export const STREET_TILE_UPDATE_WHEN_IDLE = false;
export const STREET_TILE_UPDATE_WHEN_ZOOMING = false;
export const STREET_TILE_UPDATE_INTERVAL = 50;
/** ESRI has no @2x; Leaflet requests z+1 so 2×/3× phones are sharp. */
export const STREET_TILE_DETECT_RETINA = true;
/** Extra Image() ring on top of keepBuffer. 0 = Leaflet loads the viewport. */
export const STREET_TILE_WARM_EXTRA = 0;
/** Municipality canvas ↔ street raster, whole-pane fade (not per tile). Instant Japan reset skips this. */
export const STREET_CROSSFADE_MS = 240;
export const STREET_CROSSFADE_CSS = `opacity ${STREET_CROSSFADE_MS}ms ease`;
/**
 * Extra CSS pixels on each raster tile so adjacent 256×256 images overlap.
 * Closes the classic Leaflet 1px gap at fractional zoom / non-integer DPR.
 */
export const TILE_BLEED_PX = 1;

/** Individual dots when the pin tier first opens. */
export const PIN_DOT_RADIUS = 5.5;
/** Deep street zoom (~z18). */
export const PIN_DOT_RADIUS_MAX = 8.5;
export const PIN_DOT_ZOOM_IN = 13;
export const PIN_DOT_SELECTED_EXTRA = 1;
/** Selected radius at pin-tier entry; prefer {@link selectedPinDotRadius} while zooming. */
export const PIN_DOT_SELECTED_RADIUS = PIN_DOT_RADIUS + PIN_DOT_SELECTED_EXTRA;
/** Converged dots stay in the same language, only slightly larger. */
export const PIN_CLUSTER_RADIUS_MIN = 6.5;
export const PIN_CLUSTER_RADIUS_MAX = 9.5;
/** Vivid and legible over all 6 AQI heat fills without looking opaque/boxy. */
export const PIN_DOT_FILL_OPACITY = 0.92;
/** Bright vivid violet-purple so municipality dots pop clearly over green/yellow/orange/red fills. */
export const CLUSTER_DOT_COLOR = "#a855f7";
/** Subtle soft outer glow behind purple dots for clean contrast without a hard border or bubble. */
export const CLUSTER_DOT_HALO_COLOR = "#1e0b36";
export const CLUSTER_DOT_HALO_OPACITY = 0.42;
/** MapLibre GeoJSON cluster radius in CSS pixels (splits progressively while zooming). */
export const REPORT_CLUSTER_RADIUS = 20;
/**
 * Clustering stops at z10 so all clusters break down into individual dots by z11,
 * strictly before the municipality -> street-view handoff (~z11.25-z13.75).
 */
export const REPORT_CLUSTER_MAX_ZOOM = 10;
export const REPORT_CLUSTER_MIN_POINTS = 2;
/** Invisible hit radius in CSS pixels (~28px across). */
export const PIN_DOT_HIT_RADIUS = 14;
export const USER_DOT_RADIUS = 5;

/** Street-level camera (~z16) centered on a cluster or municipality overlay dot. */
export const STREET_CLUSTER_LNG_DELTA = 0.008;
export const STREET_CLUSTER_LAT_DELTA = 0.0055;

export const STREET_TILE_LEAFLET_OPTIONS = {
  attribution: STREET_TILE_ATTRIBUTION,
  className: STREET_TILE_CLASS,
  pane: "cr-street",
  maxNativeZoom: STREET_TILE_MAX_NATIVE_ZOOM,
  maxZoom: STREET_TILE_MAX_ZOOM,
  keepBuffer: STREET_TILE_KEEP_BUFFER,
  updateWhenIdle: STREET_TILE_UPDATE_WHEN_IDLE,
  updateWhenZooming: STREET_TILE_UPDATE_WHEN_ZOOMING,
  updateInterval: STREET_TILE_UPDATE_INTERVAL,
  detectRetina: STREET_TILE_DETECT_RETINA,
} as const;

export const DARK_TILE_LEAFLET_OPTIONS = {
  attribution: DARK_TILE_ATTRIBUTION,
  className: DARK_TILE_CLASS,
  pane: "cr-dark",
  maxNativeZoom: STREET_TILE_MAX_NATIVE_ZOOM,
  maxZoom: STREET_TILE_MAX_ZOOM,
  keepBuffer: DARK_TILE_KEEP_BUFFER,
  updateWhenIdle: STREET_TILE_UPDATE_WHEN_IDLE,
  updateWhenZooming: STREET_TILE_UPDATE_WHEN_ZOOMING,
  updateInterval: STREET_TILE_UPDATE_INTERVAL,
  detectRetina: STREET_TILE_DETECT_RETINA,
} as const;

export function streetTilesEnabled(
  layer: "macro" | "prefecture" | "municipality" | "pins",
): boolean {
  return layer === "pins";
}

/** Leaflet zoom from a longitude span (uncapped — pin radius needs z17–18). */
export function leafletZoomFromView(longitudeDelta: number): number {
  return Math.log2(360 / Math.max(longitudeDelta, 0.0008));
}

export function pinDotRadiusForZoom(zoom: number): number {
  const span = Math.max(1, STREET_TILE_MAX_ZOOM - PIN_DOT_ZOOM_IN);
  const t = Math.min(1, Math.max(0, (zoom - PIN_DOT_ZOOM_IN) / span));
  return PIN_DOT_RADIUS + t * (PIN_DOT_RADIUS_MAX - PIN_DOT_RADIUS);
}

export function selectedPinDotRadius(zoom: number): number {
  return pinDotRadiusForZoom(zoom) + PIN_DOT_SELECTED_EXTRA;
}

export function clusterDotRadius(count: number, zoom = PIN_DOT_ZOOM_IN): number {
  const base = pinDotRadiusForZoom(zoom);
  const bump = count <= 6 ? 1 : 1.5;
  return Math.min(PIN_CLUSTER_RADIUS_MAX, Math.max(PIN_CLUSTER_RADIUS_MIN, base + bump));
}

export interface TileCoord {
  z: number;
  x: number;
  y: number;
}

const TILE_SIZE = 256;

function lngToTileX(lng: number, z: number): number {
  return ((lng + 180) / 360) * 2 ** z;
}

function latToTileY(lat: number, z: number): number {
  const sin = Math.sin((lat * Math.PI) / 180);
  const y = 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI);
  return y * 2 ** z;
}

/** Tile coords covering a viewport plus `extra` tiles on every side. */
export function streetTilesAroundView(
  view: {
    latitude: number;
    longitude: number;
    latitudeDelta: number;
    longitudeDelta: number;
  },
  extra = STREET_TILE_WARM_EXTRA,
  zoom = Math.round(leafletZoomFromView(view.longitudeDelta)),
): TileCoord[] {
  const z = Math.max(0, Math.min(STREET_TILE_MAX_NATIVE_ZOOM, zoom));
  const minLng = view.longitude - view.longitudeDelta / 2;
  const maxLng = view.longitude + view.longitudeDelta / 2;
  const minLat = view.latitude - view.latitudeDelta / 2;
  const maxLat = view.latitude + view.latitudeDelta / 2;
  const minX = Math.floor(lngToTileX(minLng, z)) - extra;
  const maxX = Math.floor(lngToTileX(maxLng, z)) + extra;
  const minY = Math.floor(latToTileY(maxLat, z)) - extra;
  const maxY = Math.floor(latToTileY(minLat, z)) + extra;
  const n = 2 ** z;
  const out: TileCoord[] = [];
  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      const wrapX = ((x % n) + n) % n;
      if (y < 0 || y >= n) continue;
      out.push({ z, x: wrapX, y });
    }
  }
  return out;
}

export function streetTileUrlFor(coord: TileCoord, _subdomain = "a"): string {
  return STREET_TILE_URL.replace("{z}", String(coord.z))
    .replace("{y}", String(coord.y))
    .replace("{x}", String(coord.x));
}

export { TILE_SIZE as STREET_TILE_CSS_SIZE };
