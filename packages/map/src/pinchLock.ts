/**
 * Double-buffered lock: a persistent full-Japan backdrop under a transparent
 * high-res viewport canvas, both children of the active tile container so
 * Leaflet scales them with the tiles. The high-res sheet is redrawn when the
 * tile zoom changes or the viewport would slide off the painted pad; the
 * backdrop rebuilds only when the tile zoom or national heat signature changes.
 */
import { DARK_TILE_LAND_COLOR, STREET_CROSSFADE_CSS, TILE_BLEED_PX } from "./basemap";
import { JAPAN_LAND_BOX } from "./lock";

/** Street tiles are a regular light sheet; do not invert the pane Leaflet transforms. */
export const DARK_TILE_IMAGE_FILTER = "none";
/**
 * Leaflet CSS sets `mix-blend-mode: plus-lighter` on tiles (Chromium #600120).
 * Combined with 1px bleed that additive blend paints a bright grid at every
 * tile edge; `normal` plus the bleed closes gaps without lighting the overlap.
 */

export const LEAFLET_PINCH_CSS =
  ".leaflet-container{background:#0b1220 !important;}" +
  ".leaflet-container:not(.cr-ready){opacity:0 !important;}" +
  ".leaflet-tile-pane{filter:none !important;will-change:transform;opacity:1 !important;}" +
  ".leaflet-container img.leaflet-tile,.leaflet-tile-pane img.leaflet-tile,.leaflet-cr-dark-pane img.leaflet-tile,.leaflet-cr-street-pane img.leaflet-tile{filter:none;transition:none !important;mix-blend-mode:normal !important;}" +
  ".leaflet-cr-dark-pane img.leaflet-tile{background:" +
  DARK_TILE_LAND_COLOR +
  ";visibility:inherit!important;}" +
  ".leaflet-cr-land-pane{z-index:140;}" +
  ".leaflet-cr-dark-pane{opacity:1;}" +
  ".leaflet-cr-street-pane{opacity:0;transition:" +
  STREET_CROSSFADE_CSS +
  ";}" +
  ".leaflet-container.cr-streets .leaflet-cr-street-pane{opacity:1;}" +
  "[data-cr-lock-wrap],[data-cr-backdrop-wrap]{transition:" +
  STREET_CROSSFADE_CSS +
  ";opacity:1;}" +
  ".leaflet-container.cr-streets [data-cr-lock-wrap],.leaflet-container.cr-streets [data-cr-backdrop-wrap]{opacity:0;}" +
  ".leaflet-container.cr-streets-snap [data-cr-lock-wrap]," +
  ".leaflet-container.cr-streets-snap [data-cr-backdrop-wrap]," +
  ".leaflet-container.cr-streets-snap .leaflet-cr-street-pane{transition:none !important;}" +
  "canvas[data-cr-lock],canvas[data-cr-backdrop]{opacity:1;}" +
  "[data-cr-backdrop-wrap]{z-index:0;}" +
  "[data-cr-lock-wrap]{z-index:1;}" +
  ".cr-lock-tile{background:transparent;}" +
  ".leaflet-overlay-pane svg,.leaflet-cr-heat-pane svg{visibility:hidden !important;}" +
  ".cr-area-label-wrap,.cr-cluster-wrap{visibility:hidden !important;}" +
  ".leaflet-zoom-animated{transform-origin:0 0 !important;-webkit-transform-origin:0 0 !important;}" +
  ".leaflet-zoom-anim .leaflet-zoom-animated{transition:none !important;}";

/**
 * Body of `installLeafletPinchLock`. `L` is the Leaflet namespace.
 * One string so the WebView and the dashboard run the same lock.
 */
export const PINCH_LOCK_BODY = `
  if (!L.DomUtil || L.DomUtil.__crPinchLock) return;
  L.DomUtil.__crPinchLock = true;
  var ua = (typeof navigator !== "undefined" && navigator.userAgent) || "";
  if (/iP(hone|ad|od)/.test(ua)) {
    var origTransform = L.DomUtil.setTransform;
    L.DomUtil.setTransform = function (el, offset, scale) {
      var isSvg = el && String(el.tagName).toLowerCase() === "svg";
      if (!isSvg) return origTransform.call(this, el, offset, scale);
      var pos = offset || { x: 0, y: 0 };
      el.style.transform = "translate(" + pos.x + "px," + pos.y + "px)" + (scale ? " scale(" + scale + ")" : "");
    };
  }
  if (L.GridLayer && L.GridLayer.prototype && !L.GridLayer.prototype.__crTileBleed) {
    L.GridLayer.prototype.__crTileBleed = true;
    var origInitTile = L.GridLayer.prototype._initTile;
    L.GridLayer.prototype._initTile = function (tile) {
      origInitTile.call(this, tile);
      var size = this.getTileSize();
      tile.style.width = (size.x + ${TILE_BLEED_PX}) + "px";
      tile.style.height = (size.y + ${TILE_BLEED_PX}) + "px";
    };
  }
  if (L.GridLayer && L.GridLayer.prototype && L.GridLayer.prototype._updateLevels && !L.GridLayer.prototype.__crSingleLevel) {
    L.GridLayer.prototype.__crSingleLevel = true;
    var origUpdateLevels = L.GridLayer.prototype._updateLevels;
    L.GridLayer.prototype._updateLevels = function () {
      var level = origUpdateLevels.apply(this, arguments);
      if (this.options && this.options.className === "cr-lock-grid") return level;
      var levels = this._levels;
      if (!levels) return level;
      var current = this._tileZoom;
      for (var z in levels) {
        var el = levels[z] && levels[z].el;
        if (!el) continue;
        var on = Number(z) === current;
        el.style.opacity = on ? "1" : "0";
        el.style.visibility = on ? "visible" : "hidden";
      }
      return level;
    };
  }
  if (!L.Map || !L.Map.addInitHook) return;
  L.Map.addInitHook(function () {
    var map = this;
    if (!map.getPane("cr-land")) {
      var landPane = map.createPane("cr-land");
      landPane.style.zIndex = "140";
    }
    if (!map.getPane("cr-dark")) {
      var darkPane = map.createPane("cr-dark");
      darkPane.style.zIndex = "150";
    }
    if (!map.getPane("cr-street")) {
      var streetPane = map.createPane("cr-street");
      streetPane.style.zIndex = "250";
    }
    if (L.GridLayer) {
      var LockGrid = L.GridLayer.extend({
        createTile: function () { return L.DomUtil.create("div", "cr-lock-tile"); }
      });
      map.addLayer(new LockGrid({
        pane: "tilePane",
        opacity: 1,
        className: "cr-lock-grid",
        updateWhenIdle: false,
        updateWhenZooming: false,
        keepBuffer: 4
      }));
    }
    var wrap = document.createElement("div");
    wrap.setAttribute("data-cr-lock-wrap", "1");
    wrap.style.position = "absolute";
    wrap.style.zIndex = "5";
    wrap.style.pointerEvents = "none";
    wrap.style.transform = "none";
    var canvas = document.createElement("canvas");
    canvas.setAttribute("data-cr-lock", "1");
    canvas.style.position = "absolute";
    canvas.style.left = "0";
    canvas.style.top = "0";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.pointerEvents = "none";
    canvas.style.transform = "none";
    canvas.__crMap = map;
    wrap.appendChild(canvas);
    var ctx = canvas.getContext("2d");
    var backWrap = document.createElement("div");
    backWrap.setAttribute("data-cr-backdrop-wrap", "1");
    backWrap.style.position = "absolute";
    backWrap.style.zIndex = "0";
    backWrap.style.pointerEvents = "none";
    backWrap.style.transform = "none";
    var backCanvas = document.createElement("canvas");
    backCanvas.setAttribute("data-cr-backdrop", "1");
    backCanvas.style.position = "absolute";
    backCanvas.style.left = "0";
    backCanvas.style.top = "0";
    backCanvas.style.width = "100%";
    backCanvas.style.height = "100%";
    backCanvas.style.pointerEvents = "none";
    backWrap.appendChild(backCanvas);
    var backCtx = backCanvas.getContext("2d");
    var drawnBackSig = null;
    var drawnZoom = null;
    var drawnEl = null;
    var cover = null;
    var dirty = true;
    var scheduled = false;
    var hitLayers = [];
    var pinHits = [];

    function tileLevel() {
      var lock = null, found = null;
      map.eachLayer(function (layer) {
        if (!layer._level || !layer._level.el) return;
        if (layer.options && layer.options.className === "cr-lock-grid") lock = layer._level;
        else if (!found) found = layer._level;
      });
      return lock || found;
    }

    function hideOriginal() {
      var names = ["overlayPane", "cr-heat"];
      for (var p = 0; p < names.length; p++) {
        var pane = map.getPane(names[p]);
        if (!pane) continue;
        var nodes = pane.querySelectorAll("svg");
        for (var i = 0; i < nodes.length; i++) nodes[i].style.visibility = "hidden";
      }
      var labels = map.getContainer().querySelectorAll(".cr-area-label-wrap, .cr-cluster-wrap");
      for (var j = 0; j < labels.length; j++) labels[j].style.visibility = "hidden";
    }

    function flattenRings(latlngs, acc) {
      if (!latlngs || !latlngs.length) return;
      if (typeof latlngs[0].lat === "number") { acc.push(latlngs); return; }
      for (var i = 0; i < latlngs.length; i++) flattenRings(latlngs[i], acc);
    }

    function ringBox(ring) {
      var minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;
      for (var i = 0; i < ring.length; i++) {
        if (ring[i].lat < minLat) minLat = ring[i].lat;
        if (ring[i].lat > maxLat) maxLat = ring[i].lat;
        if (ring[i].lng < minLng) minLng = ring[i].lng;
        if (ring[i].lng > maxLng) maxLng = ring[i].lng;
      }
      return { minLat: minLat, maxLat: maxLat, minLng: minLng, maxLng: maxLng };
    }

    function toLevel(latlng, level) {
      var abs = map.project(latlng, level.zoom);
      return { x: abs.x - level.origin.x, y: abs.y - level.origin.y };
    }

    function japanLevelBox(level) {
      var nw = toLevel({ lat: ${JAPAN_LAND_BOX.maxLat}, lng: ${JAPAN_LAND_BOX.minLng} }, level);
      var se = toLevel({ lat: ${JAPAN_LAND_BOX.minLat}, lng: ${JAPAN_LAND_BOX.maxLng} }, level);
      return {
        x: Math.min(nw.x, se.x),
        y: Math.min(nw.y, se.y),
        w: Math.abs(se.x - nw.x),
        h: Math.abs(se.y - nw.y)
      };
    }

    function asLatLng(pt) {
      if (!pt) return null;
      if (typeof pt.lat === "number") return pt;
      if (typeof pt.latitude === "number") return { lat: pt.latitude, lng: pt.longitude };
      if (pt.length >= 2) return { lat: pt[0], lng: pt[1] };
      return null;
    }

    function backdropSig() {
      var heat = (typeof window !== "undefined" && window.__CR_JAPAN_BACKDROP_HEAT) || [];
      var s = String(heat.length);
      for (var i = 0; i < heat.length; i++) {
        s += ":" + (heat[i].fillColor || "") + "," + (heat[i].fillOpacity == null ? "" : heat[i].fillOpacity);
      }
      return s;
    }

    function traceRing(c, ring, level) {
      if (!ring.length) return;
      var p0 = toLevel(ring[0], level);
      c.moveTo(p0.x, p0.y);
      for (var i = 1; i < ring.length; i++) {
        var p = toLevel(ring[i], level);
        c.lineTo(p.x, p.y);
      }
      c.closePath();
    }

    function viewportBox(level) {
      var size = map.getSize();
      var nw = map.containerPointToLatLng([0, 0]);
      var se = map.containerPointToLatLng([size.x, size.y]);
      var a = toLevel(nw, level);
      var b = toLevel(se, level);
      return {
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        w: Math.abs(b.x - a.x),
        h: Math.abs(b.y - a.y)
      };
    }

    function coversViewport(level) {
      if (!cover || drawnEl !== level.el || drawnZoom !== level.zoom) return false;
      var view = viewportBox(level);
      var marginX = view.w * 0.05;
      var marginY = view.h * 0.05;
      return view.x - marginX >= cover.x &&
        view.y - marginY >= cover.y &&
        view.x + view.w + marginX <= cover.x + cover.w &&
        view.y + view.h + marginY <= cover.y + cover.h;
    }

    function maybeReveal() {
      if (!wrap.parentNode || canvas.getAttribute("data-cr-drawn") !== "1") return;
      map.getContainer().classList.add("cr-ready");
    }

    function attachWraps(level) {
      if (backWrap.parentNode !== level.el) {
        if (level.el.firstChild) level.el.insertBefore(backWrap, level.el.firstChild);
        else level.el.appendChild(backWrap);
      }
      if (wrap.parentNode !== level.el) level.el.appendChild(wrap);
    }

    function rebuildBackdrop() {
      var level = tileLevel();
      if (!level || !level.el || !backCtx) return;
      var box = japanLevelBox(level);
      if (!(box.w > 1) || !(box.h > 1)) return;
      var sig = level.zoom + "|" + backdropSig();
      if (sig === drawnBackSig && backWrap.parentNode === level.el) return;
      var maxPx = 2048;
      var fit = Math.min(1, maxPx / Math.max(box.w, box.h));
      var w = Math.max(1, Math.round(box.w * fit));
      var h = Math.max(1, Math.round(box.h * fit));
      if (backCanvas.width !== w) backCanvas.width = w;
      if (backCanvas.height !== h) backCanvas.height = h;
      backWrap.style.left = box.x + "px";
      backWrap.style.top = box.y + "px";
      backWrap.style.width = box.w + "px";
      backWrap.style.height = box.h + "px";
      var sx = w / box.w, sy = h / box.h;
      backCtx.setTransform(sx, 0, 0, sy, -box.x * sx, -box.y * sy);
      backCtx.imageSmoothingEnabled = true;
      backCtx.globalCompositeOperation = "source-over";
      backCtx.globalAlpha = 1;
      backCtx.fillStyle = "#0b1220";
      backCtx.fillRect(box.x, box.y, box.w, box.h);
      backCtx.globalCompositeOperation = "destination-out";
      backCtx.beginPath();
      var landRings = (typeof window !== "undefined" && window.__CR_JAPAN_LAND) || [];
      for (var li = 0; li < landRings.length; li++) {
        var raw = landRings[li];
        if (!raw || raw.length < 3) continue;
        var landRing = [];
        for (var lp = 0; lp < raw.length; lp++) {
          var ll = asLatLng(raw[lp]);
          if (ll) landRing.push(ll);
        }
        if (landRing.length < 3) continue;
        traceRing(backCtx, landRing, level);
      }
      backCtx.fill();
      backCtx.globalCompositeOperation = "destination-over";
      backCtx.fillStyle = "${DARK_TILE_LAND_COLOR}";
      backCtx.fillRect(box.x, box.y, box.w, box.h);
      backCtx.globalCompositeOperation = "source-over";
      var heats = (typeof window !== "undefined" && window.__CR_JAPAN_BACKDROP_HEAT) || [];
      for (var hi = 0; hi < heats.length; hi++) {
        var cell = heats[hi];
        var rings = cell.rings || [];
        backCtx.fillStyle = cell.fillColor || "#86efac";
        for (var hr = 0; hr < rings.length; hr++) {
          var ring = [];
          var src = rings[hr] || [];
          for (var rp = 0; rp < src.length; rp++) {
            var pt = asLatLng(src[rp]);
            if (pt) ring.push(pt);
          }
          if (ring.length < 3) continue;
          backCtx.beginPath();
          traceRing(backCtx, ring, level);
          backCtx.globalAlpha = cell.fillOpacity == null ? 0.42 : cell.fillOpacity;
          backCtx.fill("nonzero");
        }
        backCtx.globalAlpha = 1;
      }
      attachWraps(level);
      drawnBackSig = sig;
      backCanvas.__crBackdrop = 1;
    }

    function rebuild() {
      var level = tileLevel();
      if (!level || !level.el || !ctx) return;
      var view = viewportBox(level);
      if (!(view.w > 1) || !(view.h > 1)) return;
      var t0 = typeof performance !== "undefined" ? performance.now() : 0;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var padFrac = 1.6;
      var maxPx = /iP(hone|ad|od)/.test(ua) ? 4096 : 8192;
      var padX = view.w * padFrac, padY = view.h * padFrac;
      var w = view.w + padX * 2, h = view.h + padY * 2;
      if ((w * dpr > maxPx || h * dpr > maxPx) && dpr > 1) dpr = 1;
      w = view.w + padX * 2;
      h = view.h + padY * 2;
      while (padX > view.w * 0.5 && w * dpr > maxPx) {
        padX *= 0.7;
        w = view.w + padX * 2;
      }
      while (padY > view.h * 0.5 && h * dpr > maxPx) {
        padY *= 0.7;
        h = view.h + padY * 2;
      }
      var minX = view.x - padX, minY = view.y - padY;
      var nextW = Math.max(1, Math.round(w * dpr));
      var nextH = Math.max(1, Math.round(h * dpr));
      if (canvas.width !== nextW) canvas.width = nextW;
      if (canvas.height !== nextH) canvas.height = nextH;
      wrap.style.left = minX + "px";
      wrap.style.top = minY + "px";
      wrap.style.width = w + "px";
      wrap.style.height = h + "px";
      canvas.__crDpr = dpr;
      ctx.setTransform(dpr, 0, 0, dpr, -minX * dpr, -minY * dpr);
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(minX, minY, w, h);
      hitLayers = [];
      pinHits = [];
      var masks = [];
      var heats = [];
      var labels = [];
      var dots = [];
      var clusters = [];
      map.eachLayer(function (layer) {
        if (layer.getLatLngs) {
          var opt = layer.options || {};
          if (opt.pane === "cr-land" || (opt.className && String(opt.className).indexOf("cr-japan-land-fill") >= 0)) return;
          var mask = String(opt.fillColor || "").toLowerCase() === "#0b1220" && (opt.fillOpacity || 0) >= 0.99;
          (mask ? masks : heats).push(layer);
          return;
        }
        if (!layer.getLatLng) return;
        var icon = layer.options && layer.options.icon;
        var cls = (icon && icon.options && icon.options.className) || "";
        if (cls.indexOf("cr-area-label") >= 0) labels.push(layer);
        else if (cls.indexOf("cr-cluster") >= 0) clusters.push(layer);
        else if (layer.getRadius) dots.push(layer);
      });
      var viewLatLng = map.getBounds();
      var south = viewLatLng.getSouth();
      var north = viewLatLng.getNorth();
      var west = viewLatLng.getWest();
      var east = viewLatLng.getEast();
      var latPad = (north - south) * 1.6;
      var lngPad = (east - west) * 1.6;
      function ringOnScreen(ring) {
        var box = ringBox(ring);
        if (box.maxLng - box.minLng > 40 || box.maxLat - box.minLat > 40) return false;
        return box.maxLat >= south - latPad && box.minLat <= north + latPad &&
          box.maxLng >= west - lngPad && box.minLng <= east + lngPad;
      }
      var painted = 0;
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "${DARK_TILE_LAND_COLOR}";
      ctx.beginPath();
      var landRings = (typeof window !== "undefined" && window.__CR_JAPAN_LAND) || [];
      for (var li = 0; li < landRings.length; li++) {
        var raw = landRings[li];
        if (!raw || raw.length < 3) continue;
        var landRing = [];
        for (var lp = 0; lp < raw.length; lp++) {
          var ll = asLatLng(raw[lp]);
          if (ll) landRing.push(ll);
        }
        if (landRing.length < 3 || !ringOnScreen(landRing)) continue;
        traceRing(ctx, landRing, level);
        painted += 1;
      }
      ctx.fill();
      for (var hi = 0; hi < heats.length; hi++) {
        var layer = heats[hi];
        var opt = layer.options || {};
        var heatRings = [];
        flattenRings(layer.getLatLngs(), heatRings);
        ctx.strokeStyle = opt.color || "#000";
        ctx.lineWidth = opt.weight || 0;
        ctx.lineJoin = opt.lineJoin || "round";
        ctx.lineCap = opt.lineCap || "round";
        for (var hr = 0; hr < heatRings.length; hr++) {
          if (!ringOnScreen(heatRings[hr])) continue;
          ctx.beginPath();
          traceRing(ctx, heatRings[hr], level);
          ctx.globalAlpha = 1;
          ctx.fillStyle = "${DARK_TILE_LAND_COLOR}";
          ctx.fill("nonzero");
          ctx.fillStyle = opt.fillColor || opt.color || "#000";
          ctx.globalAlpha = opt.fillOpacity == null ? 0 : opt.fillOpacity;
          ctx.fill("nonzero");
          if (opt.stroke !== false && opt.weight) {
            ctx.globalAlpha = opt.opacity == null ? 1 : opt.opacity;
            ctx.stroke();
          }
          painted += 1;
        }
        ctx.globalAlpha = 1;
        if (opt.interactive) hitLayers.push({ layer: layer, rings: heatRings });
      }
      var scale = map.getZoomScale(map.getZoom(), level.zoom) || 1;
      function snapPx(v) { return Math.round(v * dpr) / dpr; }
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.miterLimit = 2;
      for (var t = 0; t < labels.length; t++) {
        var marker = labels[t];
        var textEl = marker._icon && marker._icon.querySelector(".cr-area-label");
        var label = textEl ? textEl.textContent : "";
        if (!label) continue;
        var fontSize = 13;
        var opacity = 1;
        if (textEl) {
          var parsed = parseFloat(textEl.style.fontSize);
          if (parsed) fontSize = parsed;
          if (textEl.style.opacity) opacity = parseFloat(textEl.style.opacity);
        }
        var at = toLevel(marker.getLatLng(), level);
        var tx = Math.round((at.x - minX) * dpr);
        var ty = Math.round((at.y - minY) * dpr);
        var fsPx = Math.max(12, Math.round((fontSize / scale) * dpr));
        ctx.globalAlpha = opacity;
        ctx.font = "600 " + fsPx + "px -apple-system, BlinkMacSystemFont, 'Hiragino Sans', 'Noto Sans JP', sans-serif";
        ctx.lineWidth = Math.max(Math.round(2.6 * dpr), 3);
        ctx.strokeStyle = "rgba(11,18,32,0.96)";
        ctx.strokeText(label, tx, ty);
        ctx.fillStyle = "#e8eef7";
        ctx.fillText(label, tx, ty);
        ctx.globalAlpha = 1;
      }
      ctx.restore();
      for (var di = 0; di < dots.length; di++) {
        var dot = dots[di];
        var dopt = dot.options || {};
        var dAt = toLevel(dot.getLatLng(), level);
        var dR = (dot.getRadius() || 8) / scale;
        ctx.beginPath();
        ctx.arc(snapPx(dAt.x), snapPx(dAt.y), dR, 0, Math.PI * 2);
        ctx.fillStyle = dopt.fillColor || dopt.color || "#38bdf8";
        ctx.globalAlpha = dopt.fillOpacity == null ? 0.72 : dopt.fillOpacity;
        ctx.fill();
        ctx.globalAlpha = 1;
        if (dopt.stroke !== false && dopt.weight) {
          ctx.lineWidth = Math.max(dopt.weight / scale, 1);
          ctx.strokeStyle = dopt.color || "#ffffff";
          ctx.stroke();
        }
        if (dopt.interactive !== false) pinHits.push({ layer: dot, x: dAt.x, y: dAt.y, r: Math.max(dR, 14 / scale) });
      }
      for (var ci = 0; ci < clusters.length; ci++) {
        var cl = clusters[ci];
        var badge = cl._icon && cl._icon.querySelector(".cr-cluster-badge");
        var countText = badge ? (badge.textContent || "").trim() : "";
        var bg = badge && badge.style ? badge.style.background || badge.style.backgroundColor : "";
        if (!bg) bg = "#2563eb";
        var cAt = toLevel(cl.getLatLng(), level);
        var cx = snapPx(cAt.x);
        var cy = snapPx(cAt.y);
        var n = parseInt(countText, 10);
        if (!(n > 0)) n = 2;
        var cR = Math.min(6, 5 + (n > 6 ? 1 : 0)) / scale;
        ctx.beginPath();
        ctx.arc(cx, cy, cR, 0, Math.PI * 2);
        ctx.fillStyle = bg;
        ctx.globalAlpha = 0.72;
        ctx.fill();
        ctx.globalAlpha = 1;
        pinHits.push({ layer: cl, x: cAt.x, y: cAt.y, r: Math.max(cR, 14 / scale) });
      }
      attachWraps(level);
      drawnZoom = level.zoom;
      drawnEl = level.el;
      cover = { x: minX, y: minY, w: w, h: h };
      canvas.setAttribute("data-cr-drawn", painted || dots.length || clusters.length ? "1" : "0");
      canvas.__crRebuilds = (canvas.__crRebuilds || 0) + 1;
      canvas.__crLastRebuildMs = (typeof performance !== "undefined" ? performance.now() : 0) - t0;
      canvas.__crWidth = canvas.width;
      canvas.__crHeight = canvas.height;
      hideOriginal();
      maybeReveal();
    }

    map.on("click", function (ev) {
      var level = tileLevel();
      if (!level || !cover || !ctx) return;
      var at = toLevel(ev.latlng, level);
      var dpr = canvas.__crDpr || Math.min(window.devicePixelRatio || 1, 3);
      for (var pi = pinHits.length - 1; pi >= 0; pi--) {
        var pin = pinHits[pi];
        var dx = at.x - pin.x;
        var dy = at.y - pin.y;
        if (dx * dx + dy * dy <= pin.r * pin.r) {
          ev._crPinHit = true;
          if (ev.originalEvent) L.DomEvent.stopPropagation(ev.originalEvent);
          pin.layer.fire("click", { originalEvent: ev.originalEvent, latlng: ev.latlng, _crPinHit: true });
          return;
        }
      }
      var px = (at.x - cover.x) * dpr;
      var py = (at.y - cover.y) * dpr;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      for (var i = hitLayers.length - 1; i >= 0; i--) {
        var entry = hitLayers[i];
        ctx.beginPath();
        for (var r = 0; r < entry.rings.length; r++) {
          var ring = entry.rings[r];
          if (!ring.length) continue;
          var p0 = toLevel(ring[0], level);
          ctx.moveTo((p0.x - cover.x) * dpr, (p0.y - cover.y) * dpr);
          for (var k = 1; k < ring.length; k++) {
            var p = toLevel(ring[k], level);
            ctx.lineTo((p.x - cover.x) * dpr, (p.y - cover.y) * dpr);
          }
          ctx.closePath();
        }
        if (ctx.isPointInPath(px, py)) {
          ctx.restore();
          ev._crPinHit = true;
          if (ev.originalEvent) L.DomEvent.stopPropagation(ev.originalEvent);
          entry.layer.fire("click", { originalEvent: ev.originalEvent, latlng: ev.latlng, _crPinHit: true });
          return;
        }
      }
      ctx.restore();
    });

    function schedule(force) {
      if (force) dirty = true;
      if (scheduled) return;
      scheduled = true;
      var raf = (typeof requestAnimationFrame === "function") ? requestAnimationFrame : function (fn) { setTimeout(fn, 16); };
      raf(function () {
        scheduled = false;
        var level = tileLevel();
        if (!level || !level.el) return;
        rebuildBackdrop();
        if (wrap.parentNode !== level.el) dirty = true;
        if (!dirty && coversViewport(level)) {
          attachWraps(level);
          maybeReveal();
          return;
        }
        dirty = false;
        rebuild();
      });
    }

    // Leaflet already CSS-transforms the tile level element (and this canvas)
    // on every pinch/pan frame. Reprojecting Japan here on move/zoom is what
    // made the map lag the finger. Redraw only after the gesture, or when layers change.
    map.on("layeradd layerremove viewreset cr-heat-style", function () { schedule(true); });
    map.on("zoomend", function () { schedule(true); });
    map.on("moveend", function () { schedule(false); });
    if (L.Path && L.Path.prototype && !L.Path.prototype.__crHeatStyle) {
      L.Path.prototype.__crHeatStyle = true;
      var origSetStyle = L.Path.prototype.setStyle;
      L.Path.prototype.setStyle = function () {
        var result = origSetStyle.apply(this, arguments);
        var owner = this._map;
        if (owner && owner.fire) owner.fire("cr-heat-style");
        return result;
      };
    }
    map.on("zoom move", function () {
      var level = tileLevel();
      if (!level || !level.el) return;
      if (wrap.parentNode !== level.el || backWrap.parentNode !== level.el || !coversViewport(level)) schedule(true);
    });
    map.on("resize", function () { schedule(true); });
    map.on("tileload", function () {
      maybeReveal();
    });
    schedule(true);
  });
`;

/** Patch Leaflet so heat polygons share the tile transform. Safe to call more than once. */
export function installLeafletPinchLock(leafletNamespace: object): void {
  const run = new Function("L", PINCH_LOCK_BODY) as (leafletNamespace: object) => void;
  run(leafletNamespace);
}
