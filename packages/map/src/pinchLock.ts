/**
 * Mask, heat fills, and area names are painted on one canvas that is a child of
 * the active tile container. Leaflet scales that container during a pinch or a
 * wheel zoom, so the fills and the tiles share one transform. The canvas is
 * redrawn when the tile zoom changes, or when a pan or pinch would otherwise
 * slide the viewport off the painted area.
 */

/** Street tiles are already a dark canvas; do not invert the pane Leaflet transforms. */
export const DARK_TILE_IMAGE_FILTER = "none";

export const LEAFLET_PINCH_CSS =
  ".leaflet-container{background:#0b1220 !important;}" +
  ".leaflet-container:not(.cr-ready){opacity:0 !important;}" +
  ".leaflet-tile-pane{filter:none !important;will-change:transform;}" +
  ".leaflet-tile-pane img.leaflet-tile{filter:none;}" +
  ".cr-lock-tile{background:transparent;}" +
  ".leaflet-overlay-pane svg{visibility:hidden !important;}" +
  ".cr-area-label-wrap{visibility:hidden !important;}" +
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
  if (!L.Map || !L.Map.addInitHook) return;
  L.Map.addInitHook(function () {
    var map = this;
    if (L.GridLayer) {
      var LockGrid = L.GridLayer.extend({
        createTile: function () { return L.DomUtil.create("div", "cr-lock-tile"); }
      });
      map.addLayer(new LockGrid({
        pane: "tilePane",
        opacity: 1,
        className: "cr-lock-grid",
        updateWhenIdle: true,
        updateWhenZooming: false,
        keepBuffer: 2
      }));
    }
    var canvas = document.createElement("canvas");
    canvas.setAttribute("data-cr-lock", "1");
    canvas.style.position = "absolute";
    canvas.style.zIndex = "5";
    canvas.style.pointerEvents = "none";
    canvas.style.transform = "none";
    canvas.__crMap = map;
    var ctx = canvas.getContext("2d");
    var drawnZoom = null;
    var drawnEl = null;
    var cover = null;
    var dirty = true;
    var scheduled = false;
    var hitLayers = [];

    function tileLevel() {
      var found = null;
      map.eachLayer(function (layer) {
        if (!layer._level || !layer._level.el) return;
        if (layer._url) found = layer._level;
        else if (!found) found = layer._level;
      });
      return found;
    }

    function hideOriginal() {
      var pane = map.getPane("overlayPane");
      if (pane) {
        var nodes = pane.querySelectorAll("svg");
        for (var i = 0; i < nodes.length; i++) nodes[i].style.visibility = "hidden";
      }
      var labels = map.getContainer().querySelectorAll(".cr-area-label-wrap");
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

    function traceRing(ring, level) {
      if (!ring.length) return;
      var p0 = toLevel(ring[0], level);
      ctx.moveTo(p0.x, p0.y);
      for (var i = 1; i < ring.length; i++) {
        var p = toLevel(ring[i], level);
        ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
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
      var marginX = view.w * 0.6;
      var marginY = view.h * 0.6;
      return view.x - marginX >= cover.x &&
        view.y - marginY >= cover.y &&
        view.x + view.w + marginX <= cover.x + cover.w &&
        view.y + view.h + marginY <= cover.y + cover.h;
    }

    function maybeReveal() {
      if (!canvas.parentNode || canvas.getAttribute("data-cr-drawn") !== "1") return;
      map.getContainer().classList.add("cr-ready");
    }

    function rebuild() {
      var level = tileLevel();
      if (!level || !level.el || !ctx) return;
      var view = viewportBox(level);
      if (!(view.w > 1) || !(view.h > 1)) return;
      var t0 = typeof performance !== "undefined" ? performance.now() : 0;
      var android = /Android/i.test(ua);
      var padX = view.w * 0.6, padY = view.h * 0.6;
      var minX = view.x - padX, minY = view.y - padY;
      var w = view.w + padX * 2, h = view.h + padY * 2;
      var dpr = android ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
      var maxPx = android ? 1600 : 2048;
      if (w * dpr > maxPx) dpr = maxPx / w;
      if (h * dpr > maxPx) dpr = Math.min(dpr, maxPx / h);
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      canvas.style.left = minX + "px";
      canvas.style.top = minY + "px";
      canvas.style.width = w + "px";
      canvas.style.height = h + "px";
      ctx.setTransform(dpr, 0, 0, dpr, -minX * dpr, -minY * dpr);
      ctx.clearRect(minX, minY, w, h);
      ctx.fillStyle = "#0b1220";
      ctx.fillRect(minX, minY, w, h);
      hitLayers = [];
      var masks = [];
      var heats = [];
      var labels = [];
      map.eachLayer(function (layer) {
        if (layer.getLatLngs) {
          var opt = layer.options || {};
          var mask = String(opt.fillColor || "").toLowerCase() === "#0b1220" && (opt.fillOpacity || 0) >= 0.99;
          (mask ? masks : heats).push(layer);
          return;
        }
        if (!layer.getLatLng) return;
        var icon = layer.options && layer.options.icon;
        var cls = (icon && icon.options && icon.options.className) || "";
        if (cls.indexOf("cr-area-label") >= 0) labels.push(layer);
      });
      var viewLatLng = map.getBounds();
      var south = viewLatLng.getSouth();
      var north = viewLatLng.getNorth();
      var west = viewLatLng.getWest();
      var east = viewLatLng.getEast();
      var latPad = (north - south) * 0.8;
      var lngPad = (east - west) * 0.8;
      function ringOnScreen(ring) {
        var box = ringBox(ring);
        if (box.maxLng - box.minLng > 40 || box.maxLat - box.minLat > 40) return false;
        return box.maxLat >= south - latPad && box.minLat <= north + latPad &&
          box.maxLng >= west - lngPad && box.minLng <= east + lngPad;
      }
      var punched = 0;
      if (masks.length) {
        ctx.globalCompositeOperation = "destination-out";
        ctx.beginPath();
        for (var m = 0; m < masks.length; m++) {
          var rings = [];
          flattenRings(masks[m].getLatLngs(), rings);
          for (var r = 0; r < rings.length; r++) {
            if (!ringOnScreen(rings[r])) continue;
            traceRing(rings[r], level);
            punched += 1;
          }
        }
        ctx.fill();
        ctx.globalCompositeOperation = "source-over";
      }
      for (var hi = 0; hi < heats.length; hi++) {
        var layer = heats[hi];
        var opt = layer.options || {};
        var heatRings = [];
        flattenRings(layer.getLatLngs(), heatRings);
        ctx.beginPath();
        for (var hr = 0; hr < heatRings.length; hr++) {
          if (!ringOnScreen(heatRings[hr])) continue;
          traceRing(heatRings[hr], level);
        }
        ctx.fillStyle = opt.fillColor || opt.color || "#000";
        ctx.globalAlpha = opt.fillOpacity == null ? 0 : opt.fillOpacity;
        ctx.fill(opt.fillRule === "evenodd" ? "evenodd" : "nonzero");
        ctx.globalAlpha = opt.opacity == null ? 1 : opt.opacity;
        if (opt.stroke !== false && opt.weight) {
          ctx.strokeStyle = opt.color || "#000";
          ctx.lineWidth = opt.weight;
          ctx.lineJoin = opt.lineJoin || "round";
          ctx.lineCap = opt.lineCap || "round";
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        if (opt.interactive) hitLayers.push({ layer: layer, rings: heatRings });
      }
      var scale = map.getZoomScale(map.getZoom(), level.zoom) || 1;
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
        ctx.globalAlpha = opacity;
        ctx.font = "600 " + (fontSize / scale) + "px system-ui, 'Hiragino Sans', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.lineJoin = "round";
        ctx.miterLimit = 2;
        ctx.lineWidth = Math.max(2.2 / scale, 1.2);
        ctx.strokeStyle = "rgba(11,18,32,0.92)";
        ctx.strokeText(label, at.x, at.y);
        ctx.fillStyle = "#e8eef7";
        ctx.fillText(label, at.x, at.y);
        ctx.globalAlpha = 1;
      }
      level.el.appendChild(canvas);
      drawnZoom = level.zoom;
      drawnEl = level.el;
      cover = { x: minX, y: minY, w: w, h: h };
      canvas.setAttribute("data-cr-drawn", heats.length || punched ? "1" : "0");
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
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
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
          if (ev.originalEvent) L.DomEvent.stopPropagation(ev.originalEvent);
          entry.layer.fire("click", { originalEvent: ev.originalEvent, latlng: ev.latlng });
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
        if (canvas.parentNode !== level.el) dirty = true;
        if (!dirty && coversViewport(level)) {
          if (canvas.parentNode !== level.el) level.el.appendChild(canvas);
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
    map.on("layeradd layerremove viewreset", function () { schedule(true); });
    map.on("zoomend", function () { schedule(true); });
    map.on("moveend", function () { schedule(false); });
    map.on("resize", function () { schedule(true); });
    map.on("tileload", function () {
      var level = tileLevel();
      if (level && level.el && canvas.parentNode !== level.el) level.el.appendChild(canvas);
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
