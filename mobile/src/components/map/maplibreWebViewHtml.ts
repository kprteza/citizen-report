import { STREET_CROSSFADE_MS, STREET_TILE_MAX_ZOOM } from "../../../../packages/map/src/basemap";
import {
  HEAT_MESH_MUNICIPALITY_STROKE_MIN_DEG,
  HEAT_MESH_PREFECTURE_STROKE_MIN_DEG,
  HEAT_MESH_STROKE_MIN_DEG,
} from "../../../../packages/map/src/heatMesh";
import {
  ISSUE_ICON_COLORS,
  ISSUE_ICON_FALLBACK_COLOR,
  ISSUE_ICON_GLYPHS,
  ISSUE_ICON_SIZE,
  ISSUE_ICON_SIZE_SELECTED,
  ISSUE_ICON_TYPES,
} from "../../../../packages/map/src/issueIcons";
import { japanLandCompactSource } from "../../../../packages/map/src/japanLandCompact";
import { japanFillZoomSource } from "../../../../packages/map/src/lock";
import { MAPLIBRE_WORLD_PX } from "../../../../packages/map/src/lock";
import { EVALUATE_SHEET_SRC } from "../../../../packages/map/src/liveTierEvaluatorSrc";
import {
  MAP_SEA_COLOR,
  MAPLIBRE_HOST_CSS,
  MAPLIBRE_LAYER_IDS,
  MAPLIBRE_SOURCE_IDS,
  OPENFREEMAP_MAXZOOM,
  OPENFREEMAP_MINZOOM,
  buildCitizenMapStyle,
  heatCountFillExpression,
  sheetPaintOps,
} from "../../../../packages/map/src/maplibreStyle";

export { MAPLIBRE_INJECT_CHUNK, appendPayloadScript, payloadChunks } from "./maplibreInject";

const STYLE_JSON = JSON.stringify(buildCitizenMapStyle());
const SHEET_PAINT_JSON = JSON.stringify({
  macro: sheetPaintOps("macro", false),
  prefecture: sheetPaintOps("prefecture", false),
  municipality: sheetPaintOps("municipality", false),
  street: sheetPaintOps("municipality", true),
});
const GLYPHS_JSON = JSON.stringify(ISSUE_ICON_GLYPHS);
const TYPES_JSON = JSON.stringify(ISSUE_ICON_TYPES);
const COLORS_JSON = JSON.stringify(ISSUE_ICON_COLORS);
const SOURCE_IDS = JSON.stringify(MAPLIBRE_SOURCE_IDS);
const LAYER_IDS = JSON.stringify(MAPLIBRE_LAYER_IDS);
const HEAT_FILL_LOADED_JSON = JSON.stringify(heatCountFillExpression(true));

/**
 * Small shell only. MapLibre UMD (~1MB) and Japan land GeoJSON (~1.2MB) are
 * injected in chunks after load — Android WebView `source.html` cannot carry
 * a 2MB document across the Binder.
 */
export const MAPLIBRE_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<style>
${MAPLIBRE_HOST_CSS}
html, body, #map {
  margin: 0; padding: 0; width: 100%; height: 100%;
  background: ${MAP_SEA_COLOR};
  overflow: hidden;
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
}
</style>
</head>
<body>
<div id="map"></div>
<script>
(function() {
  window.__CR_T0 = Date.now();
  function post(msg) {
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(msg));
  }
  function mark(name) {
    var t = Date.now() - window.__CR_T0;
    post({ type: "timing", mark: name, t: t });
    try { console.log("[citizen-map]", name, t + "ms"); } catch (e) {}
  }
  window.__CR_MARK = mark;
  mark("html");
  window.__CR_POST = post;
  window.onerror = function(message, source, line, col, err) {
    post({
      type: "error",
      source: source || "window",
      message: String((err && err.message) || message),
      line: line || 0,
      col: col || 0
    });
  };
  window.onunhandledrejection = function(ev) {
    var reason = ev && ev.reason;
    post({
      type: "error",
      source: "unhandledrejection",
      message: String(reason && reason.message ? reason.message : reason)
    });
  };

  var NativeWorker = window.Worker;
  var blobSrc = {};
  var OrigBlob = window.Blob;
  window.Blob = function(parts, opts) {
    var blob = arguments.length ? new OrigBlob(parts, opts) : new OrigBlob();
    try {
      var text = "";
      var arr = parts || [];
      for (var i = 0; i < arr.length; i++) {
        var part = arr[i];
        if (typeof part === "string") text += part;
        else if (part && typeof TextDecoder !== "undefined") {
          try { text += new TextDecoder().decode(part); } catch (e) {}
        }
      }
      blob.__crText = text;
    } catch (e) {}
    return blob;
  };
  window.Blob.prototype = OrigBlob.prototype;
  try { Object.setPrototypeOf(window.Blob, OrigBlob); } catch (e) {}
  var origCreate = URL.createObjectURL.bind(URL);
  var origRevoke = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = function(obj) {
    var url = origCreate(obj);
    if (obj && obj.__crText) blobSrc[url] = obj.__crText;
    return url;
  };
  URL.revokeObjectURL = function(url) {
    delete blobSrc[url];
    origRevoke(url);
  };

  function MainThreadWorker(url) {
    var host = this;
    this.onmessage = null;
    this.onerror = null;
    this._out = [];
    this._ready = false;
    this._queue = [];
    var incoming = [];
    var origin = (window.location && window.location.origin) || "null";
    if (typeof WorkerGlobalScope === "undefined") {
      window.WorkerGlobalScope = function WorkerGlobalScope() {};
    }
    var scope = {
      self: null,
      location: { href: String(url), origin: origin, protocol: "blob:" },
      postMessage: function(data) {
        var evt = { data: data };
        setTimeout(function() {
          if (typeof host.onmessage === "function") host.onmessage(evt);
          for (var i = 0; i < host._out.length; i++) host._out[i](evt);
        }, 0);
      },
      addEventListener: function(type, fn) {
        if (type === "message") incoming.push(fn);
      },
      removeEventListener: function(type, fn) {
        if (type !== "message") return;
        incoming = incoming.filter(function(x) { return x !== fn; });
      },
      importScripts: function() {},
      Worker: MainThreadWorker,
      close: function() {},
      WorkerGlobalScope: WorkerGlobalScope
    };
    scope.self = scope;
    try { Object.setPrototypeOf(scope, WorkerGlobalScope.prototype); } catch (e) {}
    this._scope = scope;
    this._incoming = incoming;
    function run(code) {
      try {
        var fn = new Function(
          "self",
          "var location=self.location;" +
          "var postMessage=function(data,t){return self.postMessage(data,t);};" +
          "var addEventListener=function(type,fn,opt){return self.addEventListener(type,fn,opt);};" +
          "var removeEventListener=function(type,fn,opt){return self.removeEventListener(type,fn,opt);};" +
          "var importScripts=function(){};" +
          "var Worker=self.Worker;" +
          code
        );
        fn.call(scope, scope);
        host._ready = true;
        var queued = host._queue;
        host._queue = [];
        for (var i = 0; i < queued.length; i++) host._postIn(queued[i]);
      } catch (err) {
        post({ type: "error", source: "worker-shim", message: String(err && err.message || err) });
        try { console.error("[cr-worker-shim]", err); } catch (e2) {}
      }
    }
    var code = blobSrc[String(url)] || "";
    if (!code && String(url).indexOf("data:") === 0) {
      try {
        var comma = String(url).indexOf(",");
        code = comma >= 0 ? decodeURIComponent(String(url).slice(comma + 1)) : "";
      } catch (e) { code = ""; }
    }
    if (!code && String(url).indexOf("blob:") === 0) {
      try {
        var xhr = new XMLHttpRequest();
        xhr.open("GET", String(url), false);
        xhr.send();
        code = xhr.responseText || "";
      } catch (e) {}
    }
    if (!code) {
      var emptyMsg = "empty worker source for " + String(url).slice(0, 48);
      post({ type: "error", source: "worker-shim", message: emptyMsg });
      try { console.error("[cr-worker-shim]", emptyMsg); } catch (e2) {}
    }
    run(code);
  }
  MainThreadWorker.prototype.postMessage = function(data) {
    if (!this._ready) { this._queue.push(data); return; }
    this._postIn(data);
  };
  MainThreadWorker.prototype._postIn = function(data) {
    var evt = { data: data };
    var scope = this._scope;
    var incoming = this._incoming;
    setTimeout(function() {
      if (typeof scope.onmessage === "function") scope.onmessage(evt);
      for (var i = 0; i < incoming.length; i++) incoming[i].call(scope, evt);
    }, 0);
  };
  MainThreadWorker.prototype.addEventListener = function(type, fn) {
    if (type === "message") this._out.push(fn);
  };
  MainThreadWorker.prototype.removeEventListener = function(type, fn) {
    this._out = this._out.filter(function(x) { return x !== fn; });
  };
  MainThreadWorker.prototype.terminate = function() {};

  var forceShim = /(?:\\?|&)crWorker=shim\\b/.test(String((window.location && window.location.search) || "")) ||
    window.__CR_FORCE_WORKER_SHIM === true;
  window.Worker = function(url, opts) {
    var code = blobSrc[String(url)] || "";
    if (!forceShim && NativeWorker) {
      try { return new NativeWorker(url, opts); } catch (e) {}
      if (code) {
        try {
          return new NativeWorker("data:text/javascript;charset=utf-8," + encodeURIComponent(code), opts);
        } catch (e2) {}
      }
    }
    post({ type: "error", source: "worker", message: "blob Worker unavailable; using main-thread shim" });
    try { console.warn("[cr-worker] using main-thread shim"); } catch (e3) {}
    return new MainThreadWorker(url);
  };
  if (NativeWorker) {
    try { window.Worker.prototype = NativeWorker.prototype; } catch (e) {}
  }

  function webglOk() {
    try {
      var c = document.createElement("canvas");
      return !!(c.getContext("webgl2") || c.getContext("webgl") || c.getContext("experimental-webgl"));
    } catch (e) { return false; }
  }

  window.__CR_START = function() {
    if (window.__CR_STARTED) return;
    window.__CR_STARTED = true;
    mark("maplibre-js");
    var maplibregl = window.maplibregl;
    if (!maplibregl || !webglOk()) {
      post({ type: "webgl-unavailable" });
      return;
    }
    try {
      if (maplibregl.setWorkerCount) maplibregl.setWorkerCount(1);
    } catch (e) {}
    ${japanFillZoomSource()}
    ${japanLandCompactSource()}
    var SOURCE_IDS = ${SOURCE_IDS};
    var LAYER_IDS = ${LAYER_IDS};
    var SHEET_PAINT = ${SHEET_PAINT_JSON};
    var __CR_EVAL_SHEET = ${EVALUATE_SHEET_SRC};
    window.__CR_EVAL_SHEET = __CR_EVAL_SHEET;
    window.__CR_LIVE_PAYLOAD = { prefs: [], macros: [], munis: [], prefsReady: false };
    var ISSUE_GLYPHS = ${GLYPHS_JSON};
    var ISSUE_TYPES = ${TYPES_JSON};
    var ISSUE_COLORS = ${COLORS_JSON};
    var ISSUE_FALLBACK = ${JSON.stringify(ISSUE_ICON_FALLBACK_COLOR)};
    var CROSSFADE = ${STREET_CROSSFADE_MS};
    var ICON_SIZE = ${ISSUE_ICON_SIZE};
    var ICON_SIZE_SEL = ${ISSUE_ICON_SIZE_SELECTED};
    var EMPTY = { type: "FeatureCollection", features: [] };

    function clampOpenFreeMapZoom() {
      var src = map.getSource(SOURCE_IDS.openmaptiles);
      if (!src) return;
      src.minzoom = ${OPENFREEMAP_MINZOOM};
      src.maxzoom = ${OPENFREEMAP_MAXZOOM};
    }
    function applyJapanFill(force) {
      var c = map.getContainer();
      var w = Math.max(2, c.clientWidth), h = Math.max(2, c.clientHeight);
      var cam = crJapanCamera(w, h);
      var prevMin = map.__crMinZoom;
      map.setMaxBounds(crJapanMaxBounds(w, h));
      map.setMinZoom(cam.zoom);
      map.__crMinZoom = cam.zoom;
      var atOldMin = prevMin == null || map.getZoom() <= prevMin + 0.08;
      if (force || !map.__crPlaced || (atOldMin && Math.abs(cam.zoom - (prevMin || cam.zoom)) > 0.02)) {
        map.jumpTo({ center: cam.center, zoom: cam.zoom });
        map.__crPlaced = true;
      } else if (map.getZoom() < cam.zoom) {
        map.setZoom(cam.zoom);
      }
    }
    var lastSheetKey = "";
    var streetWanted = false;
    var muniReady = false;
    var heatMeshReady = { macro: false, prefecture: false, municipality: false };
    var heatCountHeld = {};
    var HEAT_FILL_LOADED = ${HEAT_FILL_LOADED_JSON};
    var HEAT_FILL_LAYERS = {};
    HEAT_FILL_LAYERS[LAYER_IDS.heatMacro] = 1;
    HEAT_FILL_LAYERS[LAYER_IDS.heatPrefecture] = 1;
    HEAT_FILL_LAYERS[LAYER_IDS.heatFill] = 1;
    function heatSourceId(layer) {
      return layer === "macro" ? SOURCE_IDS.heatMacro : layer === "prefecture" ? SOURCE_IDS.heatPrefecture : SOURCE_IDS.heat;
    }
    function heatFillLayer(layer) {
      return layer === "macro" ? LAYER_IDS.heatMacro : layer === "prefecture" ? LAYER_IDS.heatPrefecture : LAYER_IDS.heatFill;
    }
    var HEAT_STROKE_MIN = {
      macro: ${HEAT_MESH_STROKE_MIN_DEG},
      prefecture: ${HEAT_MESH_PREFECTURE_STROKE_MIN_DEG},
      municipality: ${HEAT_MESH_MUNICIPALITY_STROKE_MIN_DEG}
    };
    function withHeatStrokes(layer, fc) {
      if (!fc || !fc.features || !fc.features.length) return fc || EMPTY;
      for (var k = 0; k < fc.features.length; k++) {
        if (fc.features[k].properties && fc.features[k].properties.role === "stroke") return fc;
      }
      var minDeg = HEAT_STROKE_MIN[layer] || 0;
      var out = fc.features.slice();
      for (var i = 0; i < fc.features.length; i++) {
        var feat = fc.features[i];
        var geom = feat && feat.geometry;
        if (!geom || geom.type !== "MultiPolygon") continue;
        var polys = geom.coordinates || [];
        var lines = [];
        for (var p = 0; p < polys.length; p++) {
          var ring = polys[p] && polys[p][0];
          if (!ring || ring.length < 4) continue;
          if (minDeg > 0) {
            var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
            for (var r = 0; r < ring.length; r++) {
              var x = ring[r][0], y = ring[r][1];
              if (x < minX) minX = x; if (x > maxX) maxX = x;
              if (y < minY) minY = y; if (y > maxY) maxY = y;
            }
            if (Math.max(maxX - minX, maxY - minY) < minDeg) continue;
          }
          lines.push(ring);
        }
        if (lines.length) {
          var code = String((feat.properties && feat.properties.code) || feat.id || "");
          var sid = code + ":stroke";
          out.push({
            type: "Feature",
            id: sid,
            properties: { id: sid, code: sid, layer: layer, role: "stroke" },
            geometry: { type: "MultiLineString", coordinates: lines }
          });
        }
      }
      return { type: "FeatureCollection", features: out };
    }
    function notifyMacroPainted() {
      if (window.__CR_MACRO_PAINTED) return;
      window.__CR_MACRO_PAINTED = true;
      if (!window.__CR_HEAT_MARKED) {
        window.__CR_HEAT_MARKED = true;
        mark("first-heat");
      }
      requestAnimationFrame(function() {
        post({ type: "macro-painted" });
      });
    }
    function flushHeatCounts(layer) {
      if (!heatMeshReady[layer]) return;
      var held = heatCountHeld[layer];
      if (!held || !held.ready) return;
      var id = heatSourceId(layer);
      try { map.removeFeatureState({ source: id }); } catch (e) {}
      var next = held.counts || {};
      for (var code in next) {
        try { map.setFeatureState({ source: id, id: code }, { count: next[code] }); } catch (e) {}
      }
      try { map.setPaintProperty(heatFillLayer(layer), "fill-color", HEAT_FILL_LOADED); } catch (e) {}
      if (layer === "macro") notifyMacroPainted();
    }
    function applySheet(heat, street, instant) {
      var ops = street ? SHEET_PAINT.street : SHEET_PAINT[heat];
      if (!ops) ops = SHEET_PAINT.macro;
      var leavingStreet = lastSheetKey.slice(-2) === ":1" && !street;
      lastSheetKey = heat + ":" + (street ? "1" : "0");
      var duration = instant ? 0 : CROSSFADE;
      for (var i = 0; i < ops.length; i++) {
        var op = ops[i];
        if (!map.getLayer(op.layer)) continue;
        var delay = leavingStreet && !instant && HEAT_FILL_LAYERS[op.layer] && op.property === "fill-opacity" ? CROSSFADE : 0;
        try { map.setPaintProperty(op.layer, op.property + "-transition", { duration: duration, delay: delay }); } catch (e) {}
        try { map.setPaintProperty(op.layer, op.property, op.value); } catch (e) {}
      }
      streetWanted = !!street;
    }
    var lastLiveZoom = NaN;
    function applyLiveSheet(instant) {
      var payload = window.__CR_LIVE_PAYLOAD;
      if (!payload || typeof __CR_EVAL_SHEET !== "function") {
        if (instant) applySheet("macro", false, true);
        return;
      }
      var zoom = map.getZoom();
      if (!instant && isFinite(lastLiveZoom) && Math.abs(zoom - lastLiveZoom) < 1e-3) return;
      var sheet = __CR_EVAL_SHEET(currentView(), payload);
      var heat = sheet.heat === "municipality" && !muniReady ? "prefecture" : sheet.heat;
      var key = heat + ":" + (sheet.street ? "1" : "0");
      if (!instant && key === lastSheetKey) {
        lastLiveZoom = zoom;
        return;
      }
      lastLiveZoom = zoom;
      applySheet(heat, sheet.street, instant);
    }
    function currentView() {
      var c = map.getCenter();
      var b = map.getBounds();
      return {
        latitude: c.lat,
        longitude: c.lng,
        latitudeDelta: Math.max(0.0005, Math.abs(b.getNorth() - b.getSouth())),
        longitudeDelta: Math.max(0.0005, Math.abs(b.getEast() - b.getWest()))
      };
    }
    function setFc(id, data) {
      var src = map.getSource(id);
      if (src && src.setData) src.setData(data || EMPTY);
    }
    function svgFor(type, color, selected) {
      var size = selected ? ICON_SIZE_SEL : ICON_SIZE;
      var glyph = ISSUE_GLYPHS[type] || '<circle cx="12" cy="12" r="3.2"/>';
      var opacity = selected ? 0.94 : 0.8;
      var fill = color || ISSUE_COLORS[type] || ISSUE_FALLBACK;
      return '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10.6" fill="' + fill + '" fill-opacity="' + opacity + '"/><g fill="#fff">' + glyph + '</g></svg>';
    }
    function addIcon(id, svg, size) {
      if (map.hasImage(id)) return;
      var img = new Image();
      img.onload = function() {
        var canvas = document.createElement("canvas");
        canvas.width = size; canvas.height = size;
        var ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, size, size);
        if (!map.hasImage(id)) map.addImage(id, ctx.getImageData(0, 0, size, size));
      };
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    }
    function ensureIcons(pins) {
      var byType = {};
      for (var t in ISSUE_COLORS) byType[t] = ISSUE_COLORS[t];
      for (var i = 0; i < (pins || []).length; i++) {
        if (pins[i].color) byType[pins[i].issueType] = pins[i].color;
      }
      var types = ISSUE_TYPES.slice();
      for (var t in byType) if (types.indexOf(t) < 0) types.push(t);
      for (var j = 0; j < types.length; j++) {
        var type = types[j];
        var color = byType[type] || ISSUE_FALLBACK;
        addIcon("cr-icon-" + type, svgFor(type, color, false), ICON_SIZE);
        addIcon("cr-icon-" + type + "-sel", svgFor(type, color, true), ICON_SIZE_SEL);
      }
    }
    function prefetch() {
      var source = map.getSource(SOURCE_IDS.openmaptiles);
      var template = source && source.tiles && source.tiles[0];
      if (!template) return;
      var b = map.getBounds();
      var c = map.getCenter();
      var z = Math.min(14, Math.max(0, Math.round(map.getZoom())));
      var west = c.lng - Math.abs(b.getEast() - b.getWest());
      var east = c.lng + Math.abs(b.getEast() - b.getWest());
      var south = c.lat - Math.abs(b.getNorth() - b.getSouth());
      var north = c.lat + Math.abs(b.getNorth() - b.getSouth());
      function lngToX(lng) { return ((lng + 180) / 360) * Math.pow(2, z); }
      function latToY(lat) {
        var sin = Math.sin(lat * Math.PI / 180);
        return (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * Math.pow(2, z);
      }
      var minX = Math.floor(lngToX(west)), maxX = Math.floor(lngToX(east));
      var minY = Math.floor(latToY(north)), maxY = Math.floor(latToY(south));
      var n = Math.pow(2, z);
      for (var x = minX; x <= maxX; x++) {
        for (var y = minY; y <= maxY; y++) {
          if (y < 0 || y >= n) continue;
          var wrapX = ((x % n) + n) % n;
          var url = template.replace("{z}", String(z)).replace("{x}", String(wrapX)).replace("{y}", String(y));
          try { fetch(url, { mode: "cors" }).catch(function(){}); } catch (e) {}
        }
      }
    }

    var map;
    try {
      var bootW = Math.max(2, (document.getElementById("map") || {}).clientWidth || 412);
      var bootH = Math.max(2, (document.getElementById("map") || {}).clientHeight || 915);
      var boot = crJapanCamera(bootW, bootH);
      mark("map-construct");
      map = new maplibregl.Map({
        container: "map",
        style: ${STYLE_JSON},
        center: boot.center,
        zoom: boot.zoom,
        minZoom: boot.zoom,
        maxZoom: ${STREET_TILE_MAX_ZOOM},
        maxBounds: crJapanMaxBounds(bootW, bootH),
        renderWorldCopies: false,
        attributionControl: false,
        dragRotate: false,
        touchPitch: false,
        fadeDuration: 0,
        maxTileCacheSize: 250,
        localIdeographFontFamily: "sans-serif",
        canvasContextAttributes: { antialias: true, failIfMajorPerformanceCaveat: false, powerPreference: "high-performance", preserveDrawingBuffer: true },
        clickTolerance: 10,
        cooperativeGestures: false
      });
    } catch (err) {
      var message = String(err && err.message || err);
      post({ type: "error", source: "map-constructor", message: message });
      if (/webgl|WebGL|WEBGL/i.test(message)) post({ type: "webgl-unavailable" });
      else post({ type: "init-failed", message: message });
      return;
    }
    map.touchZoomRotate.disableRotation();
    map.on("error", function(e) {
      var err = e && e.error;
      post({
        type: "error",
        source: "maplibre",
        message: String(err && err.message ? err.message : (e && e.message) || "map error")
      });
    });

    var flightId = 0;
    var inFlight = false;
    var gesture = false;
    var endTimer = null;

    function beginFlight() {
      inFlight = true;
      var id = ++flightId;
      map.once("moveend", function() {
        if (id !== flightId) return;
        inFlight = false;
        post({ type: "view", view: currentView() });
      });
    }
    function scheduleGestureEnd() {
      if (endTimer) clearTimeout(endTimer);
      endTimer = setTimeout(function() {
        endTimer = null;
        if (inFlight) return;
        var was = gesture;
        gesture = false;
        if (was) post({ type: "gesture", active: false, view: currentView() });
        else post({ type: "view", view: currentView() });
      }, 90);
    }
    map.on("dragstart", function() {
      if (inFlight) { inFlight = false; flightId++; }
      if (endTimer) { clearTimeout(endTimer); endTimer = null; }
      if (!gesture) { gesture = true; post({ type: "gesture", active: true }); }
    });
    map.on("zoomstart", function() {
      if (!window.__CR_USER_ZOOMED) {
        window.__CR_USER_ZOOMED = true;
        post({ type: "user-zooming" });
      }
      if (inFlight) return;
      if (endTimer) { clearTimeout(endTimer); endTimer = null; }
      if (!gesture) { gesture = true; post({ type: "gesture", active: true }); }
    });
    var liveRaf = 0;
    map.on("zoom", function() {
      if (liveRaf) return;
      liveRaf = requestAnimationFrame(function() {
        liveRaf = 0;
        applyLiveSheet(false);
      });
    });
    map.on("zoomend", function() {
      applyLiveSheet(false);
      if (inFlight) return;
      if (gesture) scheduleGestureEnd();
      else post({ type: "view", view: currentView() });
    });
    map.on("moveend", function() {
      if (streetWanted) prefetch();
      if (inFlight) return;
      if (gesture) scheduleGestureEnd();
      else post({ type: "view", view: currentView() });
    });
    map.on("resize", applyJapanFill);
    map.on("click", function(ev) {
      var hits = map.queryRenderedFeatures(ev.point, { layers: [LAYER_IDS.dots, LAYER_IDS.icons, LAYER_IDS.heatMacro, LAYER_IDS.heatPrefecture, LAYER_IDS.heatFill] });
      if (!hits.length) post({ type: "clearMarker" });
    });
    map.on("click", LAYER_IDS.dots, function(ev) {
      if (streetWanted) return;
      if (ev.originalEvent && ev.originalEvent.stopPropagation) ev.originalEvent.stopPropagation();
      var feat = ev.features && ev.features[0];
      var props = feat && feat.properties;
      if (!props) return;
      if (props.cluster) {
        var src = map.getSource(SOURCE_IDS.dots);
        var coords = feat.geometry && feat.geometry.coordinates;
        if (!src || !coords || props.cluster_id == null) return;
        src.getClusterExpansionZoom(Number(props.cluster_id)).then(function(zoom) {
          beginFlight();
          map.easeTo({
            center: coords,
            zoom: zoom,
            duration: 450,
            essential: true
          });
        });
        return;
      }
      if (props.id) post({ type: "selectMarker", id: props.id });
    });
    map.on("click", LAYER_IDS.icons, function(ev) {
      if (ev.originalEvent && ev.originalEvent.stopPropagation) ev.originalEvent.stopPropagation();
      var props = ev.features && ev.features[0] && ev.features[0].properties;
      if (props && props.id) post({ type: "selectMarker", id: props.id });
    });
    function onHeatClick(ev) {
      if (streetWanted) return;
      if (ev.originalEvent && ev.originalEvent.stopPropagation) ev.originalEvent.stopPropagation();
      var feat = ev.features && ev.features[0];
      var id = feat && (feat.properties && feat.properties.id || feat.id);
      if (id) post({ type: "selectCell", id: String(id) });
    }
    map.on("click", LAYER_IDS.heatMacro, onHeatClick);
    map.on("click", LAYER_IDS.heatPrefecture, onHeatClick);
    map.on("click", LAYER_IDS.heatFill, onHeatClick);

    function bootReady() {
      if (window.__CR_READY) return;
      mark("style.load");
      clampOpenFreeMapZoom();
      setFc(SOURCE_IDS.japanLand, typeof crDecodeLand === "function" ? crDecodeLand() : (window.__CR_LAND || EMPTY));
      mark("japan-land");
      applyJapanFill(true);
      applyLiveSheet(true);
      ensureIcons([]);
      window.__CR_READY = true;
      mark("ready");
      post({ type: "ready" });
    }
    map.once("style.load", bootReady);
    map.once("load", bootReady);
    map.on("sourcedata", function(e) {
      if (e && e.sourceId === SOURCE_IDS.openmaptiles) clampOpenFreeMapZoom();
    });

    window.__CR_MAP = {
      getZoom: function() { return map.getZoom(); },
      getMinZoom: function() { return map.getMinZoom(); },
      sourceMaxZoom: function() {
        var src = map.getSource(SOURCE_IDS.openmaptiles);
        return src && src.maxzoom;
      },
      project: function(lat, lng) {
        var p = map.project([lng, lat]);
        return { x: p.x, y: p.y };
      },
      jumpToLngLatZoom: function(lng, lat, zoom) {
        map.jumpTo({ center: [lng, lat], zoom: zoom });
      },
      getView: currentView,
      setOverlay: function(data) {
        ensureIcons(data.pins);
        setFc(SOURCE_IDS.dots, data.dots);
        setFc(SOURCE_IDS.icons, data.icons);
        if (!window.__CR_HEAT_MARKED && muniReady) {
          window.__CR_HEAT_MARKED = true;
          mark("first-heat");
        }
      },
      setHeatMesh: function(layer, fc) {
        setFc(heatSourceId(layer), withHeatStrokes(layer, fc));
        heatMeshReady[layer] = true;
        flushHeatCounts(layer);
        if (layer === "macro" && !window.__CR_MACRO_PAINTED) {
          mark("macro-mesh");
        }
        if (layer === "municipality") {
          muniReady = true;
          applyLiveSheet(true);
          if (!window.__CR_HEAT_MARKED) {
            window.__CR_HEAT_MARKED = true;
            mark("first-heat");
          }
        }
      },
      setHeatCounts: function(layer, counts, ready) {
        heatCountHeld[layer] = { counts: counts || {}, ready: !!ready };
        flushHeatCounts(layer);
      },
      setLivePayload: function(payload) {
        window.__CR_LIVE_PAYLOAD = payload || window.__CR_LIVE_PAYLOAD;
        applyLiveSheet(false);
      },
      setLabels: function(fc) { setFc(SOURCE_IDS.labels, fc); },
      setStreetTiles: function(on, instant) {
        if (instant && !on) {
          applySheet("macro", false, true);
          return;
        }
        if (on) prefetch();
      },
      setUser: function(lat, lng) {
        if (typeof lat !== "number" || typeof lng !== "number" || !isFinite(lat) || !isFinite(lng)) {
          return;
        }
        setFc(SOURCE_IDS.user, { type: "FeatureCollection", features: [{
          type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [lng, lat] }
        }]});
      },
      resize: function() { map.resize(); applyJapanFill(); },
      zoomBy: function(delta) {
        var next = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), map.getZoom() + delta));
        beginFlight();
        map.easeTo({ zoom: next, duration: 280, essential: true });
      },
      flyTo: function(view, fitCoords, animate) {
        beginFlight();
        var national = !fitCoords && view && view.longitudeDelta > 15;
        if (national) {
          applySheet("macro", false, true);
          map.__crPlaced = false;
          applyJapanFill();
          inFlight = false;
          post({ type: "view", view: currentView() });
          return;
        }
        if (fitCoords && fitCoords.length >= 2) {
          var minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
          for (var i = 0; i < fitCoords.length; i++) {
            var lat = fitCoords[i][0], lng = fitCoords[i][1];
            if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat;
            if (lng < minLng) minLng = lng; if (lng > maxLng) maxLng = lng;
          }
          map.fitBounds([[minLng, minLat], [maxLng, maxLat]], {
            padding: 36, maxZoom: 13, duration: animate ? 450 : 0
          });
          return;
        }
        var halfLat = view.latitudeDelta / 2;
        var halfLng = view.longitudeDelta / 2;
        var width = Math.max(2, map.getContainer().clientWidth);
        var zoom = Math.log(360 * width / (Math.max(view.longitudeDelta, 1e-6) * ${MAPLIBRE_WORLD_PX})) / Math.LN2;
        zoom = Math.max(map.getMinZoom(), Math.min(16, zoom));
        if (!animate) {
          map.jumpTo({ center: [view.longitude, view.latitude], zoom: zoom });
          inFlight = false;
          post({ type: "view", view: currentView() });
          return;
        }
        map.fitBounds(
          [[view.longitude - halfLng, view.latitude - halfLat], [view.longitude + halfLng, view.latitude + halfLat]],
          { padding: 0, maxZoom: 16, duration: 720 }
        );
      }
    };
  };
})();
</script>
</body>
</html>`;
