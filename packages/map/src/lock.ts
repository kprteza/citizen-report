/**
 * Japan must still fill this much of the viewport on its larger axis.
 * The user cannot zoom out to where both the width and the height of Japan
 * are under this fraction.
 */
export const JAPAN_MIN_FILL = 0.8;

/** Degrees of padding around the national land box. Panning stops here. */
export const JAPAN_PAN_MARGIN_DEG = 1.5;

export const JAPAN_LAND_BOX = {
  minLat: 24.0,
  maxLat: 46.2,
  minLng: 122.0,
  maxLng: 154.5,
} as const;

/**
 * Default camera and the 80% zoom-out limit. Main islands plus Okinawa
 * (Yonaguni through eastern Hokkaido), not the Ogasawara chain.
 */
export const JAPAN_FIT_BOX = {
  minLat: 24.0,
  maxLat: 45.65,
  minLng: 122.93,
  maxLng: 145.82,
} as const;

/** Dark sea drawn over every country that is not Japan. */
export const OUTSIDE_JAPAN_COLOR = "#0b1220";

/** Leaflet maxBounds: [[south, west], [north, east]]. */
export function japanMaxBounds(): [[number, number], [number, number]] {
  return [
    [JAPAN_LAND_BOX.minLat - JAPAN_PAN_MARGIN_DEG, JAPAN_LAND_BOX.minLng - JAPAN_PAN_MARGIN_DEG],
    [JAPAN_LAND_BOX.maxLat + JAPAN_PAN_MARGIN_DEG, JAPAN_LAND_BOX.maxLng + JAPAN_PAN_MARGIN_DEG],
  ];
}

const WORLD_PX = 256;

/** Web Mercator Y in 0..1, matching Leaflet's EPSG:3857 (north is smaller). */
export function mercatorY(lat: number): number {
  const max = 85.0511287798;
  const clamped = Math.max(-max, Math.min(max, lat));
  const s = Math.sin((clamped * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
}

export function mercatorX(lng: number): number {
  return lng / 360 + 0.5;
}

export function japanFitCenter(): { latitude: number; longitude: number } {
  return {
    latitude: (JAPAN_FIT_BOX.minLat + JAPAN_FIT_BOX.maxLat) / 2,
    longitude: (JAPAN_FIT_BOX.minLng + JAPAN_FIT_BOX.maxLng) / 2,
  };
}

/** Pixel size of {@link JAPAN_FIT_BOX} at a Leaflet zoom. */
export function japanFitPixels(zoom: number): { width: number; height: number } {
  const scale = WORLD_PX * 2 ** zoom;
  return {
    width: Math.abs(mercatorX(JAPAN_FIT_BOX.maxLng) - mercatorX(JAPAN_FIT_BOX.minLng)) * scale,
    height: Math.abs(mercatorY(JAPAN_FIT_BOX.maxLat) - mercatorY(JAPAN_FIT_BOX.minLat)) * scale,
  };
}

/**
 * Zoom where the larger of Japan's width/viewport and height/viewport equals
 * `fill`. Fractional, so a 412px phone is not rounded down a whole level.
 */
export function japanFillZoom(
  viewportWidth: number,
  viewportHeight: number,
  fill: number = JAPAN_MIN_FILL,
): number {
  const { width, height } = japanFitPixels(0);
  const widthRatio = width / Math.max(1, viewportWidth);
  const heightRatio = height / Math.max(1, viewportHeight);
  const factor = Math.max(widthRatio, heightRatio);
  if (!(factor > 0) || !(fill > 0)) return 2;
  return Math.log2(fill / factor);
}

/** How much of the viewport Japan occupies at `zoom`. */
export function japanFillRatios(
  viewportWidth: number,
  viewportHeight: number,
  zoom: number,
): { widthRatio: number; heightRatio: number } {
  const { width, height } = japanFitPixels(zoom);
  return {
    widthRatio: width / Math.max(1, viewportWidth),
    heightRatio: height / Math.max(1, viewportHeight),
  };
}

function unproject(xPx: number, yPx: number, zoom: number): { latitude: number; longitude: number } {
  const scale = WORLD_PX * 2 ** zoom;
  const x = xPx / scale;
  const y = yPx / scale;
  const lng = (x - 0.5) * 360;
  const lat =
    (180 / Math.PI) * (2 * Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) - Math.PI / 2);
  return { latitude: lat, longitude: lng };
}

/**
 * Geographic bounds of the viewport at the 80% zoom, centered on Japan.
 * Used as maxBounds so that frame cannot be panned away.
 */
/** Same math as {@link japanFillZoom}, inlined for the Expo WebView. */
export function japanFillZoomSource(): string {
  const box = JAPAN_FIT_BOX;
  const center = japanFitCenter();
  return `function crJapanFillZoom(width, height) {
    var fill = ${JAPAN_MIN_FILL};
    function y(lat) {
      var max = 85.0511287798;
      var c = Math.max(-max, Math.min(max, lat));
      var s = Math.sin(c * Math.PI / 180);
      return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
    }
    var jw = Math.abs((${box.maxLng} - ${box.minLng}) / 360) * 256;
    var jh = Math.abs(y(${box.maxLat}) - y(${box.minLat})) * 256;
    var factor = Math.max(jw / Math.max(1, width), jh / Math.max(1, height));
    return Math.log(fill / factor) / Math.LN2;
  }
  function crJapanCenter() { return [${center.latitude}, ${center.longitude}]; }
  function crJapanFrameBounds(width, height) {
    var z = crJapanFillZoom(width, height);
    var scale = 256 * Math.pow(2, z);
    var c = crJapanCenter();
    function mercY(lat) {
      var max = 85.0511287798;
      var clamped = Math.max(-max, Math.min(max, lat));
      var s = Math.sin(clamped * Math.PI / 180);
      return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
    }
    function unproject(xPx, yPx) {
      var lng = (xPx / scale - 0.5) * 360;
      var y = yPx / scale;
      var lat = (180 / Math.PI) * (2 * Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) - Math.PI / 2);
      return [lat, lng];
    }
    var cx = (c[1] / 360 + 0.5) * scale;
    var cy = mercY(c[0]) * scale;
    var nw = unproject(cx - width / 2, cy - height / 2);
    var se = unproject(cx + width / 2, cy + height / 2);
    return [[Math.min(nw[0], se[0]), Math.min(nw[1], se[1])], [Math.max(nw[0], se[0]), Math.max(nw[1], se[1])]];
  }`;
}

export function japanFrameBounds(
  viewportWidth: number,
  viewportHeight: number,
): [[number, number], [number, number]] {
  const zoom = japanFillZoom(viewportWidth, viewportHeight);
  const center = japanFitCenter();
  const scale = WORLD_PX * 2 ** zoom;
  const cx = mercatorX(center.longitude) * scale;
  const cy = mercatorY(center.latitude) * scale;
  const nw = unproject(cx - viewportWidth / 2, cy - viewportHeight / 2, zoom);
  const se = unproject(cx + viewportWidth / 2, cy + viewportHeight / 2, zoom);
  return [
    [Math.min(nw.latitude, se.latitude), Math.min(nw.longitude, se.longitude)],
    [Math.max(nw.latitude, se.latitude), Math.max(nw.longitude, se.longitude)],
  ];
}
