/**
 * One source for the web dashboard and the Expo WebView.
 *
 * During a pinch Leaflet CSS-scales the overlay from the last settled zoom
 * while the tiles move to the current one. On a real pinch those two transforms
 * do not land on the same pixels, so the heat slides off the coastline and only
 * matches again when the gesture ends. The pinch handler redraws the vectors in
 * the current layer-pixel space instead. A CSS filter must not sit on
 * `.leaflet-tile-pane` (that pane is what Leaflet transforms). iOS WebKit also
 * mis-reads translate3d() on an SVG that has a viewBox, so that browser gets a
 * plain translate().
 */

/** Invert street tiles without filtering the pane that carries the zoom transform. */
export const DARK_TILE_IMAGE_FILTER =
  "invert(1) hue-rotate(180deg) brightness(0.88) contrast(0.92)";

export const LEAFLET_PINCH_CSS =
  ".leaflet-tile-pane{filter:none !important;}" +
  `.leaflet-tile-pane img.leaflet-tile{filter:${DARK_TILE_IMAGE_FILTER};}` +
  "svg.leaflet-zoom-animated{will-change:auto;}" +
  ".leaflet-zoom-animated{transform-origin:0 0 !important;-webkit-transform-origin:0 0 !important;}" +
  ".leaflet-zoom-anim .leaflet-zoom-animated{transition:none !important;}";

/**
 * Body of `installLeafletPinchLock`. `L` is the Leaflet namespace.
 * Kept as one string so the WebView injects the same function the dashboard calls.
 * WebKit mis-reads translate3d() on an SVG that also has a viewBox, which is
 * Leaflet's zoom transform. A plain translate() lands on the same pixels as the tiles.
 */
export const PINCH_LOCK_BODY = `
  if (!L.DomUtil || L.DomUtil.__crPinchLock) return;
  L.DomUtil.__crPinchLock = true;
  var ua = (typeof navigator !== "undefined" && navigator.userAgent) || "";
  // Chrome applies translate3d() on the SVG correctly. iOS WebKit does not
  // when the SVG also has a viewBox, so a pinch drifts until the gesture ends.
  if (/iP(hone|ad|od)/.test(ua)) {
    var origTransform = L.DomUtil.setTransform;
    L.DomUtil.setTransform = function (el, offset, scale) {
      var svg = el && String(el.tagName).toLowerCase() === "svg";
      if (!svg) return origTransform.call(this, el, offset, scale);
      var pos = offset || { x: 0, y: 0 };
      el.style.transform = "translate(" + pos.x + "px," + pos.y + "px)" + (scale ? " scale(" + scale + ")" : "");
    };
  }
  var rendererProto = L.SVG && Object.getPrototypeOf(L.SVG.prototype);
  if (!rendererProto || rendererProto.__crPinchRedraw || typeof rendererProto._onZoom !== "function") return;
  rendererProto.__crPinchRedraw = true;
  var origZoom = rendererProto._onZoom;
  rendererProto._onZoom = function (e) {
    if (e && e.pinch && this._container && this._map && !this._map._animatingZoom) {
      this._update();
      if (typeof window !== "undefined") window.__crPinchRedraws = (window.__crPinchRedraws || 0) + 1;
      return;
    }
    return origZoom.call(this, e);
  };
`;

/** Patch Leaflet so SVG zoom transforms stay on the tiles. Safe to call more than once. */
export function installLeafletPinchLock(leafletNamespace: object): void {
  const run = new Function("L", PINCH_LOCK_BODY) as (leafletNamespace: object) => void;
  run(leafletNamespace);
}
