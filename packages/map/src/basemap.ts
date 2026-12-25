/**
 * Street tiles load only in the pin/dot tier. National, region, prefecture,
 * and municipality frames stay dark sea plus Japan heat polygons — no raster
 * wait and no tile seams on first paint.
 *
 * CARTO Voyager (`rastertiles/voyager/...@2x.png`) still returns a 2 KB
 * "API KEY REQUIRED" watermark (etag `wm-*`). Humanitarian OSM Carto is the
 * same idea that still serves: soft green parks, blue water, warm roads,
 * labels in the same tiles. Leaflet `detectRetina` requests the next zoom so
 * 2×/3× phones are not stretching 1× tiles.
 */
export const STREET_TILE_URL =
  "https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png";
/** Labels ship in the HOT tiles — no second reference layer. */
export const STREET_LABEL_TILE_URL = STREET_TILE_URL;
export const STREET_TILE_SUBDOMAINS = "abc";
export const STREET_TILE_ATTRIBUTION =
  "© OpenStreetMap contributors, Tiles courtesy of HOT OSM";
export const STREET_TILE_MAX_NATIVE_ZOOM = 19;
export const STREET_TILE_MAX_ZOOM = 18;
export const STREET_TILE_KEEP_BUFFER = 6;
/** Load tiles during pan (async) so keepBuffer gaps fill without waiting for gesture end. */
export const STREET_TILE_UPDATE_WHEN_IDLE = false;
export const STREET_TILE_UPDATE_WHEN_ZOOMING = false;
export const STREET_TILE_UPDATE_INTERVAL = 50;
export const STREET_TILE_DETECT_RETINA = true;
/** Extra tile ring to Image()-prefetch on moveend beyond keepBuffer. */
export const STREET_TILE_WARM_EXTRA = 2;
/** Municipality vector ↔ street raster. Instant Japan reset skips this. */
export const STREET_CROSSFADE_MS = 260;
export const STREET_CROSSFADE_CSS = `opacity ${STREET_CROSSFADE_MS}ms ease`;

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
/** Translucent so street labels stay readable underneath. */
export const PIN_DOT_FILL_OPACITY = 0.72;
/** Invisible hit radius in CSS pixels (~28px across). */
export const PIN_DOT_HIT_RADIUS = 14;
export const USER_DOT_RADIUS = 5;

export const STREET_TILE_LEAFLET_OPTIONS = {
  subdomains: STREET_TILE_SUBDOMAINS,
  attribution: STREET_TILE_ATTRIBUTION,
  maxNativeZoom: STREET_TILE_MAX_NATIVE_ZOOM,
  maxZoom: STREET_TILE_MAX_ZOOM,
  keepBuffer: STREET_TILE_KEEP_BUFFER,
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

export function streetTileUrlFor(coord: TileCoord, subdomain = "a"): string {
  return STREET_TILE_URL.replace("{s}", subdomain)
    .replace("{z}", String(coord.z))
    .replace("{x}", String(coord.x))
    .replace("{y}", String(coord.y));
}

export { TILE_SIZE as STREET_TILE_CSS_SIZE };
