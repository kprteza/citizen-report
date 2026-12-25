/**
 * Fitted national camera: {@link JAPAN_FIT_BOX} is contained in the padded
 * hole (chips / legend / 16px sides). minZoom equals this contain zoom and
 * must never be tighter, or eastern Hokkaido and Okinawa clip.
 */
export const JAPAN_MIN_FILL = 1;

/** Degrees of padding around the national land box. Panning stops here. */
export const JAPAN_PAN_MARGIN_DEG = 1.5;

export const JAPAN_LAND_BOX = {
  minLat: 24.0,
  maxLat: 46.2,
  minLng: 122.0,
  maxLng: 154.5,
} as const;

/**
 * Default camera and the zoom-out limit. Main islands plus Okinawa
 * (Yonaguni through eastern Hokkaido), not the Ogasawara chain.
 */
export const JAPAN_FIT_BOX = {
  minLat: 24.0,
  maxLat: 45.6,
  minLng: 122.9,
  maxLng: 145.9,
} as const;

/**
 * CSS-pixel insets so Hokkaido–Okinawa sit in the hole between the filter
 * chips (top) and the heat legend (bottom), with 16px left/right padding so
 * Nemuro and Yonaguni stay on screen.
 */
export const JAPAN_FIT_INSETS = {
  top: 108,
  right: 16,
  bottom: 56,
  left: 16,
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

/**
 * Zoom MapLibre would force so the full canvas fits inside `bounds`
 * (`[[south, west], [north, east]]`). If this is above the fitted camera
 * zoom, eastern Hokkaido and Okinawa clip.
 */
export function japanMaxBoundsMinZoom(
  viewportWidth: number,
  viewportHeight: number,
  bounds: [[number, number], [number, number]] = japanMaxBounds(),
  worldPx: number = MAPLIBRE_WORLD_PX,
): number {
  const [[south, west], [north, east]] = bounds;
  const bw = Math.abs(mercatorX(east) - mercatorX(west));
  const bh = Math.abs(mercatorY(north) - mercatorY(south));
  const zW = Math.log2(Math.max(2, viewportWidth) / (bw * worldPx));
  const zH = Math.log2(Math.max(2, viewportHeight) / (bh * worldPx));
  return Math.max(zW, zH);
}

/**
 * Pan box that is never smaller than the national camera's frame, so
 * MapLibre `maxBounds` cannot raise zoom above {@link japanFillZoom}.
 */
export function japanMaxBoundsForViewport(
  viewportWidth: number,
  viewportHeight: number,
  worldPx: number = MAPLIBRE_WORLD_PX,
): [[number, number], [number, number]] {
  const frame = japanFrameBounds(viewportWidth, viewportHeight, worldPx);
  const land = japanMaxBounds();
  return [
    [Math.min(frame[0][0], land[0][0]), Math.min(frame[0][1], land[0][1])],
    [Math.max(frame[1][0], land[1][0]), Math.max(frame[1][1], land[1][1])],
  ];
}

/** Leaflet / EPSG:3857 world size at zoom 0. */
export const LEAFLET_WORLD_PX = 256;
/**
 * MapLibre/Mapbox world size at zoom 0 (512px tiles). Using Leaflet's 256 here
 * makes the national camera one zoom too high and clips Hokkaido/Okinawa.
 */
export const MAPLIBRE_WORLD_PX = 512;
const WORLD_PX = LEAFLET_WORLD_PX;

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
  const x = (mercatorX(JAPAN_FIT_BOX.minLng) + mercatorX(JAPAN_FIT_BOX.maxLng)) / 2;
  const y = (mercatorY(JAPAN_FIT_BOX.minLat) + mercatorY(JAPAN_FIT_BOX.maxLat)) / 2;
  const longitude = (x - 0.5) * 360;
  const latitude =
    (180 / Math.PI) * (2 * Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) - Math.PI / 2);
  return { latitude, longitude };
}

export function japanUsableSize(
  viewportWidth: number,
  viewportHeight: number,
): { width: number; height: number } {
  return {
    width: Math.max(2, viewportWidth - JAPAN_FIT_INSETS.left - JAPAN_FIT_INSETS.right),
    height: Math.max(2, viewportHeight - JAPAN_FIT_INSETS.top - JAPAN_FIT_INSETS.bottom),
  };
}

/** Pixel size of {@link JAPAN_FIT_BOX} at a given zoom / world size. */
export function japanFitPixels(
  zoom: number,
  worldPx: number = WORLD_PX,
): { width: number; height: number } {
  const scale = worldPx * 2 ** zoom;
  return {
    width: Math.abs(mercatorX(JAPAN_FIT_BOX.maxLng) - mercatorX(JAPAN_FIT_BOX.minLng)) * scale,
    height: Math.abs(mercatorY(JAPAN_FIT_BOX.maxLat) - mercatorY(JAPAN_FIT_BOX.minLat)) * scale,
  };
}

/**
 * Zoom where the larger of Japan's width/usable-viewport and height/usable-viewport
 * equals `fill`. Fractional, so a 412px phone is not rounded down a whole level.
 */
export function japanFillZoom(
  viewportWidth: number,
  viewportHeight: number,
  fill: number = JAPAN_MIN_FILL,
  worldPx: number = WORLD_PX,
): number {
  const usable = japanUsableSize(viewportWidth, viewportHeight);
  const { width, height } = japanFitPixels(0, worldPx);
  const widthRatio = width / usable.width;
  const heightRatio = height / usable.height;
  const factor = Math.max(widthRatio, heightRatio);
  if (!(factor > 0) || !(fill > 0)) return 2;
  return Math.log2(fill / factor);
}

/** How much of the usable (inset) viewport Japan occupies at `zoom`. */
export function japanFillRatios(
  viewportWidth: number,
  viewportHeight: number,
  zoom: number,
  worldPx: number = WORLD_PX,
): { widthRatio: number; heightRatio: number } {
  const usable = japanUsableSize(viewportWidth, viewportHeight);
  const { width, height } = japanFitPixels(zoom, worldPx);
  return {
    widthRatio: width / usable.width,
    heightRatio: height / usable.height,
  };
}

function unproject(
  xPx: number,
  yPx: number,
  zoom: number,
  worldPx: number = WORLD_PX,
): { latitude: number; longitude: number } {
  const scale = worldPx * 2 ** zoom;
  const x = xPx / scale;
  const y = yPx / scale;
  const lng = (x - 0.5) * 360;
  const lat =
    (180 / Math.PI) * (2 * Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) - Math.PI / 2);
  return { latitude: lat, longitude: lng };
}

/**
 * National camera: Japan is contained in the hole between chips/legend, and
 * the geographic center is shifted so Hokkaido is not under the top chips.
 */
export function japanFitCamera(
  viewportWidth: number,
  viewportHeight: number,
  worldPx: number = WORLD_PX,
): { center: { latitude: number; longitude: number }; zoom: number } {
  const width = Math.max(2, viewportWidth);
  const height = Math.max(2, viewportHeight);
  const zoom = japanFillZoom(width, height, JAPAN_MIN_FILL, worldPx);
  const geo = japanFitCenter();
  const scale = worldPx * 2 ** zoom;
  const gx = mercatorX(geo.longitude) * scale;
  const gy = mercatorY(geo.latitude) * scale;
  const innerCx = JAPAN_FIT_INSETS.left + japanUsableSize(width, height).width / 2;
  const innerCy = JAPAN_FIT_INSETS.top + japanUsableSize(width, height).height / 2;
  const dPx = innerCx - width / 2;
  const dPy = innerCy - height / 2;
  return {
    center: unproject(gx - dPx, gy - dPy, zoom, worldPx),
    zoom,
  };
}

/** Project a lon/lat into CSS pixels for the national camera on this viewport. */
export function japanPointToScreen(
  latitude: number,
  longitude: number,
  viewportWidth: number,
  viewportHeight: number,
  worldPx: number = WORLD_PX,
): { x: number; y: number } {
  const cam = japanFitCamera(viewportWidth, viewportHeight, worldPx);
  const scale = worldPx * 2 ** cam.zoom;
  const cx = mercatorX(cam.center.longitude) * scale;
  const cy = mercatorY(cam.center.latitude) * scale;
  const px = mercatorX(longitude) * scale;
  const py = mercatorY(latitude) * scale;
  return {
    x: viewportWidth / 2 + (px - cx),
    y: viewportHeight / 2 + (py - cy),
  };
}

/** True when a dashboard view is the country reset (Hokkaido through Okinawa). */
export function isNationalView(view: { longitudeDelta: number }): boolean {
  return view.longitudeDelta > 15;
}

/**
 * Geographic bounds of the full canvas at the national camera.
 */
export function japanFrameBounds(
  viewportWidth: number,
  viewportHeight: number,
  worldPx: number = WORLD_PX,
): [[number, number], [number, number]] {
  const cam = japanFitCamera(viewportWidth, viewportHeight, worldPx);
  const scale = worldPx * 2 ** cam.zoom;
  const cx = mercatorX(cam.center.longitude) * scale;
  const cy = mercatorY(cam.center.latitude) * scale;
  const nw = unproject(cx - viewportWidth / 2, cy - viewportHeight / 2, cam.zoom, worldPx);
  const se = unproject(cx + viewportWidth / 2, cy + viewportHeight / 2, cam.zoom, worldPx);
  return [
    [Math.min(nw.latitude, se.latitude), Math.min(nw.longitude, se.longitude)],
    [Math.max(nw.latitude, se.latitude), Math.max(nw.longitude, se.longitude)],
  ];
}

/** Same math as {@link japanFillZoom} / {@link japanFitCamera}, inlined for the Expo WebView. */
export function japanFillZoomSource(): string {
  const box = JAPAN_FIT_BOX;
  const insets = JAPAN_FIT_INSETS;
  const fill = JAPAN_MIN_FILL;
  const geo = japanFitCenter();
  const world = MAPLIBRE_WORLD_PX;
  const land = JAPAN_LAND_BOX;
  const margin = JAPAN_PAN_MARGIN_DEG;
  return `function crJapanUsable(width, height) {
    return {
      width: Math.max(2, width - ${insets.left} - ${insets.right}),
      height: Math.max(2, height - ${insets.top} - ${insets.bottom})
    };
  }
  function crJapanFillZoom(width, height) {
    var fill = ${fill};
    function y(lat) {
      var max = 85.0511287798;
      var c = Math.max(-max, Math.min(max, lat));
      var s = Math.sin(c * Math.PI / 180);
      return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
    }
    var usable = crJapanUsable(width, height);
    var jw = Math.abs((${box.maxLng} - ${box.minLng}) / 360) * ${world};
    var jh = Math.abs(y(${box.maxLat}) - y(${box.minLat})) * ${world};
    var factor = Math.max(jw / usable.width, jh / usable.height);
    return Math.log(fill / factor) / Math.LN2;
  }
  function crJapanCenter() { return [${geo.latitude}, ${geo.longitude}]; }
  function crJapanCamera(width, height) {
    var z = crJapanFillZoom(width, height);
    var scale = ${world} * Math.pow(2, z);
    var geo = crJapanCenter();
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
      return [lng, lat];
    }
    var gx = (geo[1] / 360 + 0.5) * scale;
    var gy = mercY(geo[0]) * scale;
    var usable = crJapanUsable(width, height);
    var innerCx = ${insets.left} + usable.width / 2;
    var innerCy = ${insets.top} + usable.height / 2;
    var dPx = innerCx - width / 2;
    var dPy = innerCy - height / 2;
    return { center: unproject(gx - dPx, gy - dPy), zoom: z };
  }
  function crJapanFrameBounds(width, height) {
    var cam = crJapanCamera(width, height);
    var scale = ${world} * Math.pow(2, cam.zoom);
    var c = cam.center;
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
    var cx = (c[0] / 360 + 0.5) * scale;
    var cy = mercY(c[1]) * scale;
    var nw = unproject(cx - width / 2, cy - height / 2);
    var se = unproject(cx + width / 2, cy + height / 2);
    return [[Math.min(nw[0], se[0]), Math.min(nw[1], se[1])], [Math.max(nw[0], se[0]), Math.max(nw[1], se[1])]];
  }
  function crJapanMaxBounds(width, height) {
    var frame = crJapanFrameBounds(width, height);
    var landS = ${land.minLat} - ${margin};
    var landW = ${land.minLng} - ${margin};
    var landN = ${land.maxLat} + ${margin};
    var landE = ${land.maxLng} + ${margin};
    var south = Math.min(frame[0][0], landS);
    var west = Math.min(frame[0][1], landW);
    var north = Math.max(frame[1][0], landN);
    var east = Math.max(frame[1][1], landE);
    return [[west, south], [east, north]];
  }`;
}
