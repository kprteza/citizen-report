import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type Ref,
} from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import WebView, { type WebViewMessageEvent, type WebViewProps } from "react-native-webview";

const NativeWebView = WebView as unknown as ComponentType<WebViewProps & { ref?: Ref<WebView> }>;
import {
  CLUSTER_DOT_COLOR,
  clusterDotRadius,
  clusterMarkers,
  leafletZoomFromView,
  overlayDotFillColor,
  overlayDotFillOpacity,
  PIN_DOT_FILL_OPACITY,
  pinDotRadiusForZoom,
  selectedPinDotRadius,
} from "../../domain/mapClustering";
import {
  loadMunicipalitiesForPrefectures,
  loadPrefectureBoundaries,
  macroLabelCoordinate,
  subscribeMunicipalityBoundaries,
  subscribePrefectureBoundaries,
} from "../../regions/boundaries";
import { areaLabelsForView, countsByAreaId } from "./areaLabels";
import { heatCellFillColor, heatOverlayOpacity } from "./heatFillStyle";
import { buildHeatPolygonParts } from "./heatMapPolygons";
import {
  clampMapRegion,
  JAPAN_NATIONAL_VIEW,
  japanMinZoomLevel,
  mapRegionsEqual,
  OUTSIDE_MASK_COLOR,
  OUTSIDE_MASK_FILL_OPACITY,
  sanitizeMapRegion,
} from "./japanMapLimits";
import {
  geometryLodForHeatLayer,
  heatPolygonStroke,
  resolveHeatDisplayLayer,
  simplifyRing,
} from "./mapBorderRender";
import { WEB_MAP_BACKGROUND } from "./minimalMapStyle";
import {
  japanFillZoomSource,
  LEAFLET_PINCH_CSS,
  PINCH_LOCK_BODY,
  ISSUE_ICON_COLORS,
  ISSUE_ICON_GLYPHS,
  ISSUE_ICON_SIZE,
  ISSUE_ICON_SIZE_SELECTED,
  STREET_CROSSFADE_MS,
  STREET_TILE_LEAFLET_OPTIONS,
  STREET_TILE_MAX_ZOOM,
  STREET_TILE_URL,
  STREET_TILE_WARM_EXTRA,
  DARK_TILE_LAND_COLOR,
  DARK_TILE_LEAFLET_OPTIONS,
  DARK_TILE_URL,
  JAPAN_LAND_BOX,
  japanLandFillRings,
  USER_DOT_RADIUS,
  municipalityPrefecturesNeeded,
} from "../../../../packages/map/src/index";
import type { MapCoordinate } from "./japanMapLimits";
import {
  zoomForDelta,
  type HeatCellView,
  type MapMarker,
  type MapRegionView,
  type ReportMapProps,
} from "./types";
import { LEAFLET_CSS } from "./leafletCss";
import { LEAFLET_JS } from "./leafletJs";

function bridgeEpsilon(_layer: string): number {
  // The bundled rings are already the resolution we want. Simplifying again
  // on the bridge replaced smooth coasts with long chords.
  return 0;
}

/** Fewer vertices over the WebView bridge so a zoom-end redraw stays cheap on Android. */
function bridgeRings(rings: MapCoordinate[][], epsilon: number): [number, number][][] {
  return rings.map((ring) => {
    const simplified = epsilon > 0 && ring.length > 6 ? simplifyRing(ring, epsilon) : ring;
    return simplified.map(
      (p) =>
        [Math.round(p.latitude * 1e5) / 1e5, Math.round(p.longitude * 1e5) / 1e5] as [
          number,
          number,
        ],
    );
  });
}

const LEAFLET_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<style>
${LEAFLET_CSS}
  html, body, #map {
    margin: 0; padding: 0; width: 100%; height: 100%;
    background: #0b1220;
    overflow: hidden;
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
  }
  .leaflet-container { background: #0b1220; }
  ${LEAFLET_PINCH_CSS}
  .cr-heat-badge {
    background: rgba(15, 23, 42, 0.86);
    color: #f8fafc;
    border-radius: 12px;
    padding: 2px 7px;
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 11px;
    font-weight: 800;
    text-align: center;
    white-space: nowrap;
    transform: translate(-50%, -50%);
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35);
  }
  .leaflet-div-icon.cr-issue-icon {
    background: none !important;
    border: none !important;
    width: auto !important;
    height: auto !important;
  }
  .cr-area-label-wrap { background: none !important; border: none !important; pointer-events: none !important; }
  .cr-area-label {
    transform: translate(-50%, -50%);
    color: #e8eef7;
    font-weight: 600;
    line-height: 1;
    letter-spacing: 0.01em;
    white-space: nowrap;
    pointer-events: none;
    font-family: system-ui, -apple-system, "Hiragino Sans", "Noto Sans JP", sans-serif;
    text-shadow: 0 0 4px rgba(11,18,32,0.95), 0 1px 2px #0b1220, 1px 0 0 #0b1220, -1px 0 0 #0b1220, 0 1px 0 #0b1220, 0 -1px 0 #0b1220;
    transition: opacity 180ms linear;
  }
</style>
</head>
<body>
<div id="map"></div>
<script>${LEAFLET_JS}</script>
<script>
(function() {
  (function(L) {
    ${PINCH_LOCK_BODY}
  })(typeof L !== "undefined" ? L : window.L);
  function post(msg) {
    if (window.ReactNativeWebView) {
      window.ReactNativeWebView.postMessage(JSON.stringify(msg));
    }
  }

  ${japanFillZoomSource()}
  window.__CR_JAPAN_LAND = ${JSON.stringify(
    japanLandFillRings().map((ring) => ring.map((pt) => [pt.latitude, pt.longitude])),
  )};
  window.__CR_JAPAN_BACKDROP_HEAT = window.__CR_JAPAN_BACKDROP_HEAT || [];
  var ISSUE_GLYPHS = ${JSON.stringify(ISSUE_ICON_GLYPHS)};
  var ISSUE_COLORS = ${JSON.stringify(ISSUE_ICON_COLORS)};
  function issueIconHtml(type, color, selected) {
    var size = selected ? ${ISSUE_ICON_SIZE_SELECTED} : ${ISSUE_ICON_SIZE};
    var glyph = ISSUE_GLYPHS[type] || '<circle cx="12" cy="12" r="3.2"/>';
    var opacity = selected ? 0.94 : 0.8;
    var fill = color || ISSUE_COLORS[type] || "#64748b";
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10.6" fill="' + fill + '" fill-opacity="' + opacity + '"/><g fill="#fff">' + glyph + '</g></svg>';
  }
  function warmStreetTiles() {
    if (!streetLayers.length) return;
    var layer = streetLayers[0];
    if (!layer || !layer.getTileUrl) return;
    var z = layer._tileZoom != null ? layer._tileZoom : Math.round(map.getZoom());
    var bounds = map.getPixelBounds();
    var size = layer.getTileSize();
    var extra = ${STREET_TILE_WARM_EXTRA};
    var minX = Math.floor(bounds.min.x / size.x) - extra;
    var maxX = Math.floor(bounds.max.x / size.x) + extra;
    var minY = Math.floor(bounds.min.y / size.y) - extra;
    var maxY = Math.floor(bounds.max.y / size.y) + extra;
    for (var x = minX; x <= maxX; x++) {
      for (var y = minY; y <= maxY; y++) {
        var url = layer.getTileUrl({ x: x, y: y, z: z });
        if (!url) continue;
        var img = new Image();
        img.src = url;
      }
    }
  }
  function applyJapanFill() {
    var size = map.getSize();
    if (!size || size.x < 2 || size.y < 2) return;
    var z = crJapanFillZoom(size.x, size.y);
    var center = crJapanCenter();
    map.setMinZoom(z);
    map.setMaxBounds(crJapanFrameBounds(size.x, size.y));
    map.options.maxBoundsViscosity = 1;
    if (!map.__crPlaced) {
      map.setView(center, z, { animate: false });
      map.__crPlaced = true;
    } else if (map.getZoom() < z) {
      map.setZoom(z, { animate: false });
    }
  }
  var map = L.map("map", {
    center: [${JAPAN_NATIONAL_VIEW.latitude}, ${JAPAN_NATIONAL_VIEW.longitude}],
    zoom: ${zoomForDelta(JAPAN_NATIONAL_VIEW.longitudeDelta)},
    minZoom: ${japanMinZoomLevel()},
    maxZoom: ${STREET_TILE_MAX_ZOOM},
    zoomSnap: 0,
    zoomDelta: 1,
    zoomControl: false,
    attributionControl: false,
    preferCanvas: false,
    zoomAnimation: false,
    fadeAnimation: false,
    maxBoundsViscosity: 1,
    touchZoom: true,
    dragging: true,
    inertia: true,
    bounceAtZoomLimits: false
  });

  var renderer = L.svg({ padding: 0.5 });
  var heatPane = map.createPane("cr-heat");
  heatPane.style.zIndex = 350;
  heatPane.style.pointerEvents = "none";
  L.polygon([
    [${JAPAN_LAND_BOX.minLat}, ${JAPAN_LAND_BOX.minLng}],
    [${JAPAN_LAND_BOX.minLat}, ${JAPAN_LAND_BOX.maxLng}],
    [${JAPAN_LAND_BOX.maxLat}, ${JAPAN_LAND_BOX.maxLng}],
    [${JAPAN_LAND_BOX.maxLat}, ${JAPAN_LAND_BOX.minLng}]
  ], {
    pane: "cr-land",
    className: "cr-japan-land-fill",
    color: "transparent",
    fillColor: "${DARK_TILE_LAND_COLOR}",
    fillOpacity: 1,
    weight: 0,
    interactive: false
  }).addTo(map);
  L.tileLayer(${JSON.stringify(DARK_TILE_URL)}, Object.assign({ opacity: 1 }, ${JSON.stringify({ ...DARK_TILE_LEAFLET_OPTIONS })})).addTo(map);
  var streetWanted = false;
  var streetFadeTimer = null;

  var streetLayers = [];

  function setStreetHeatFade(street, snap) {
    var el = map.getContainer();
    if (snap) el.classList.add("cr-streets-snap");
    else el.classList.remove("cr-streets-snap");
    if (street) el.classList.add("cr-streets");
    else el.classList.remove("cr-streets");
    var heat = map.getPane("cr-heat");
    if (heat) heat.style.pointerEvents = street ? "none" : "auto";
    if (snap) void el.offsetWidth;
  }

  var baseGroup = L.layerGroup().addTo(map);
  var borderGroup = L.layerGroup().addTo(map);
  var overlayGroup = L.layerGroup().addTo(map);
  var labelGroup = L.layerGroup().addTo(map);
  var userGroup = L.layerGroup().addTo(map);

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

  map.on("dragstart", function() {
    if (inFlight) {
      inFlight = false;
      flightId++;
    }
    if (endTimer) { clearTimeout(endTimer); endTimer = null; }
    if (!gesture) {
      gesture = true;
      post({ type: "gesture", active: true });
    }
  });

  map.on("zoomstart", function() {
    if (inFlight) return;
    if (endTimer) { clearTimeout(endTimer); endTimer = null; }
    if (!gesture) {
      gesture = true;
      post({ type: "gesture", active: true });
    }
  });

  map.on("zoomend", function() {
    if (inFlight) return;
    if (gesture) scheduleGestureEnd();
    else post({ type: "view", view: currentView() });
  });
  map.on("moveend", function() {
    if (${STREET_TILE_WARM_EXTRA} > 0) warmStreetTiles();
    if (inFlight) return;
    if (gesture) scheduleGestureEnd();
    else post({ type: "view", view: currentView() });
  });
  applyJapanFill();
  map.on("resize", applyJapanFill);

  map.on("click", function(ev) {
    if (ev && ev._crPinHit) return;
    post({ type: "clearMarker" });
  });

  window.__CR_MAP = {
    setBase: function(data) {
      baseGroup.clearLayers();
      if (data.outsideMask) {
        L.polygon(data.outsideMask, {
          renderer: renderer,
          color: "transparent",
          fillColor: "${OUTSIDE_MASK_COLOR}",
          fillOpacity: ${OUTSIDE_MASK_FILL_OPACITY},
          fillRule: "evenodd",
          weight: 0,
          interactive: false
        }).addTo(baseGroup);
      }
      if (data.prefFills) {
        for (var i = 0; i < data.prefFills.length; i++) {
          L.polygon(data.prefFills[i], {
            renderer: renderer,
            color: "transparent",
            fillColor: "#e7f8f4",
            fillOpacity: 0.35,
            weight: 0,
            interactive: false
          }).addTo(baseGroup);
        }
      }
    },

    setBorders: function(data) {
      borderGroup.clearLayers();
      if (!data.lines) return;
      for (var i = 0; i < data.lines.length; i++) {
        L.polyline(data.lines[i], {
          renderer: renderer,
          color: data.color,
          weight: data.weight,
          interactive: false
        }).addTo(borderGroup);
      }
    },

    setOverlay: function(data) {
      overlayGroup.clearLayers();
      if (data.backdropHeat && data.backdropHeat.length) {
        window.__CR_JAPAN_BACKDROP_HEAT = data.backdropHeat;
      }
      var heatInteractive = !data.showStreetTiles && data.heatPolys && data.heatPolys.length;

      if (data.heatPolys) {
        for (var i = 0; i < data.heatPolys.length; i++) {
          (function(hp) {
            for (var r = 0; r < hp.rings.length; r++) {
            var poly = L.polygon(hp.rings[r], {
              pane: "cr-heat",
              color: hp.strokeColor,
              weight: hp.strokeWidth,
              dashArray: hp.dashArray || null,
              lineCap: hp.dashArray ? "butt" : "round",
              opacity: hp.fillOpacity > 0 ? 1 : 0.45,
              fillColor: hp.fillColor,
              fillOpacity: hp.fillOpacity,
              fillRule: "nonzero",
              smoothFactor: 0,
              lineJoin: "round",
              lineCap: "round",
              interactive: !!heatInteractive
            }).addTo(overlayGroup);
            if (heatInteractive) {
              poly.on("click", function(e) {
                L.DomEvent.stopPropagation(e);
                post({ type: "selectCell", id: hp.cellId });
              });
            }
            }
          })(data.heatPolys[i]);
        }
      }

      if (!data.showPins && data.badges) {
        for (var j = 0; j < data.badges.length; j++) {
          (function(b) {
            var icon = L.divIcon({
              className: "",
              html: '<div class="cr-heat-badge" style="border:1.5px solid ' + b.color + '">' + b.count + '</div>',
              iconSize: [0, 0]
            });
            var m = L.marker([b.lat, b.lng], { icon: icon }).addTo(overlayGroup);
            m.on("click", function(e) {
              L.DomEvent.stopPropagation(e);
              post({ type: "selectCell", id: b.cellId });
            });
          })(data.badges[j]);
        }
      }

      if (data.showPins && data.clusters) {
        for (var k = 0; k < data.clusters.length; k++) {
          (function(c) {
            var cm = L.circleMarker([c.lat, c.lng], {
              pane: "markerPane",
              className: "cr-cluster-dot",
              radius: c.radius || 5,
              stroke: false,
              weight: 0,
              fillColor: "${CLUSTER_DOT_COLOR}",
              fillOpacity: ${PIN_DOT_FILL_OPACITY}
            }).addTo(overlayGroup);
            cm.on("click", function(e) {
              L.DomEvent.stopPropagation(e);
              post({ type: "selectCluster", view: c.expansionView });
            });
          })(data.clusters[k]);
        }
      }

      if (data.showPins && data.pins) {
        for (var p = 0; p < data.pins.length; p++) {
          (function(pin) {
            var marker;
            if (data.showStreetTiles) {
              var size = pin.selected ? ${ISSUE_ICON_SIZE_SELECTED} : ${ISSUE_ICON_SIZE};
              var icon = L.divIcon({
                className: "cr-issue-icon",
                html: issueIconHtml(pin.issueType, pin.color, pin.selected),
                iconSize: [size, size],
                iconAnchor: [size / 2, size / 2]
              });
              marker = L.marker([pin.lat, pin.lng], { pane: "markerPane", icon: icon, zIndexOffset: pin.selected ? 600 : 400 }).addTo(overlayGroup);
            } else {
              marker = L.circleMarker([pin.lat, pin.lng], {
                pane: "markerPane",
                className: "cr-cluster-dot",
                radius: pin.radius,
                stroke: false,
                weight: 0,
                fillColor: pin.color,
                fillOpacity: pin.fillOpacity
              }).addTo(overlayGroup);
            }
            marker.on("click", function(e) {
              L.DomEvent.stopPropagation(e);
              post({ type: "selectMarker", id: pin.id });
            });
          })(data.pins[p]);
        }
      }
    },

    setLabels: function(labels) {
      labelGroup.clearLayers();
      if (!labels) return;
      function esc(value) {
        return String(value).replace(/[&<>"']/g, function(ch) {
          if (ch === "&") return "&amp;";
          if (ch === "<") return "&lt;";
          if (ch === ">") return "&gt;";
          if (ch === '"') return "&quot;";
          return "&#39;";
        });
      }
      for (var i = 0; i < labels.length; i++) {
        (function(label) {
          var icon = L.divIcon({
            className: "cr-area-label-wrap",
            html: '<div class="cr-area-label" style="opacity:' + label.opacity + ';font-size:' + label.fontSize + 'px">' + esc(label.text) + '</div>',
            iconSize: [0, 0]
          });
          L.marker([label.lat, label.lng], { icon: icon, interactive: false, keyboard: false }).addTo(labelGroup);
        })(labels[i]);
      }
    },

    zoomBy: function(delta) {
      var next = map.getZoom() + delta;
      next = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), next));
      beginFlight();
      map.flyTo(map.getCenter(), next, { duration: 0.28, easeLinearity: 0.25 });
    },

    setStreetTiles: function(on, instant) {
      streetWanted = !!on;
      if (streetFadeTimer) {
        clearTimeout(streetFadeTimer);
        streetFadeTimer = null;
      }
      if (on) {
        if (streetLayers.length === 0) {
          setStreetHeatFade(false, true);
          var tileOpts = Object.assign({ opacity: 1 }, ${JSON.stringify({ ...STREET_TILE_LEAFLET_OPTIONS })});
          var baseTiles = L.tileLayer(${JSON.stringify(STREET_TILE_URL)}, tileOpts);
          baseTiles.addTo(map);
          streetLayers = [baseTiles];
          if (${STREET_TILE_WARM_EXTRA} > 0) warmStreetTiles();
        }
        if (instant) {
          setStreetHeatFade(true, true);
        } else {
          var frames = 0;
          var waitPaint = function() {
            frames += 1;
            if (frames < 3) {
              requestAnimationFrame(waitPaint);
              return;
            }
            setStreetHeatFade(true, false);
          };
          requestAnimationFrame(waitPaint);
        }
      } else if (instant) {
        setStreetHeatFade(false, true);
        if (streetLayers.length) {
          for (var si = 0; si < streetLayers.length; si++) map.removeLayer(streetLayers[si]);
          streetLayers = [];
        }
      } else {
        setStreetHeatFade(false, false);
        streetFadeTimer = setTimeout(function() {
          streetFadeTimer = null;
          if (streetWanted || !streetLayers.length) return;
          for (var sj = 0; sj < streetLayers.length; sj++) map.removeLayer(streetLayers[sj]);
          streetLayers = [];
        }, ${STREET_CROSSFADE_MS});
      }
    },

    setUser: function(lat, lng) {
      userGroup.clearLayers();
      if (typeof lat !== "number" || typeof lng !== "number") return;
      L.circleMarker([lat, lng], {
        renderer: renderer,
        radius: ${USER_DOT_RADIUS},
        color: "#ffffff",
        weight: 1.5,
        fillColor: "#0ea5e9",
        fillOpacity: 1,
        interactive: false
      }).addTo(userGroup);
    },

    resize: function() {
      map.invalidateSize({ animate: false });
    },

    flyTo: function(view, fitCoords, animate) {
      beginFlight();
      var national = !fitCoords && view && view.longitudeDelta > 15;
      if (national) {
        streetWanted = false;
        if (streetFadeTimer) {
          clearTimeout(streetFadeTimer);
          streetFadeTimer = null;
        }
        setStreetHeatFade(false, true);
        if (streetLayers.length) {
          for (var si = 0; si < streetLayers.length; si++) map.removeLayer(streetLayers[si]);
          streetLayers = [];
        }
        applyJapanFill();
        var size = map.getSize();
        var z = crJapanFillZoom(size.x, size.y);
        map.setView(crJapanCenter(), z, { animate: false });
        inFlight = false;
        post({ type: "view", view: currentView() });
        return;
      }
      if (fitCoords && fitCoords.length >= 2) {
        var bounds = L.latLngBounds(fitCoords);
        if (animate) {
          map.flyToBounds(bounds, { duration: 0.45, padding: [36, 36], maxZoom: 13 });
        } else {
          map.fitBounds(bounds, { padding: [36, 36], maxZoom: 13, animate: false });
        }
        return;
      }
      var halfLat = view.latitudeDelta / 2;
      var halfLng = view.longitudeDelta / 2;
      var vb = [
        [view.latitude - halfLat, view.longitude - halfLng],
        [view.latitude + halfLat, view.longitude + halfLng]
      ];
      if (animate) {
        map.flyToBounds(vb, { duration: 0.45, padding: [0, 0], maxZoom: 16 });
      } else {
        map.fitBounds(vb, { padding: [0, 0], maxZoom: 16, animate: false });
      }
    }
  };

  post({ type: "ready" });
})();
</script>
</body>
</html>`;

/** Leaflet WebView map for native Android & iOS (zero API keys, zero Google Cloud billing). */
export default function LeafletReportMap({
  view,
  lodView: _lodView,
  recenterView,
  fitCoordinates,
  focusTarget,
  markers,
  heatCells = [],
  heatFillReveal = 1,
  heatTier,
  showPins,
  showStreetTiles: showStreetTilesProp,
  showHeatLabels = false,
  selectedMarkerId,
  onSelectMarker,
  onSelectCell,
  onSelectCluster,
  onGestureStateChange,
  onViewChange,
  scopeKey,
  zoomCommand,
  userLocation,
  locale = "en",
}: ReportMapProps) {
  const { t } = useTranslation();
  const webViewRef = useRef<WebView>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [mountKey, setMountKey] = useState(0);
  const webSource = useMemo(
    () => ({ html: LEAFLET_HTML, baseUrl: "https://citizen-report-japan.com" }),
    [],
  );
  const lastFocusKey = useRef<number | null>(null);
  const lastZoomKey = useRef<number | null>(null);
  const lastLayout = useRef<{ width: number; height: number } | null>(null);
  const [mapSize, setMapSize] = useState({ width: 0, height: 0 });
  const lastScopeKey = useRef<string | undefined>(undefined);
  const lastReported = useRef<MapRegionView>(sanitizeMapRegion(view));

  const safeView = sanitizeMapRegion(view);
  const targetView = sanitizeMapRegion(recenterView ?? view);

  const showStreetTiles = showStreetTilesProp ?? false;
  const heatPaintLayer = useMemo(
    () => heatTier ?? resolveHeatDisplayLayer(false, heatCells),
    [heatTier, heatCells],
  );
  const heatDisplayLayer = showStreetTiles ? "pins" : heatPaintLayer;
  const [muniGen, setMuniGen] = useState(0);
  useEffect(() => {
    const unsubMuni = subscribeMunicipalityBoundaries(() => setMuniGen((n) => n + 1));
    const unsubPref = subscribePrefectureBoundaries(() => setMuniGen((n) => n + 1));
    void loadPrefectureBoundaries();
    return () => {
      unsubMuni();
      unsubPref();
    };
  }, []);
  useEffect(() => {
    if (heatDisplayLayer !== "municipality" && !showPins) return;
    void loadMunicipalitiesForPrefectures(municipalityPrefecturesNeeded(_lodView ?? view));
  }, [_lodView, view, heatDisplayLayer, showPins]);
  const geometryLod = useMemo(() => geometryLodForHeatLayer(heatPaintLayer), [heatPaintLayer]);

  const heatCellMap = useMemo(() => {
    const map = new Map<string, HeatCellView>();
    for (const c of heatCells) map.set(c.id, c);
    return map;
  }, [heatCells]);

  const markerMap = useMemo(() => {
    const map = new Map<string, MapMarker>();
    for (const m of markers) map.set(m.id, m);
    return map;
  }, [markers]);

  const overlayPayload = useMemo(() => {
    const pinZoom = leafletZoomFromView(safeView.longitudeDelta);
    const clusters: {
      count: number;
      color: string;
      radius: number;
      lat: number;
      lng: number;
      expansionView: MapRegionView;
    }[] = [];
    const pins: {
      id: string;
      color: string;
      lat: number;
      lng: number;
      selected: boolean;
      radius: number;
      issueType: string;
      fillOpacity: number;
    }[] = [];
    if (showPins) {
      const items = clusterMarkers(markers, safeView, { cluster: !showStreetTiles });
      for (const item of items) {
        if (item.kind === "cluster") {
          clusters.push({
            count: item.count,
            color: item.color,
            radius: clusterDotRadius(item.count, pinZoom),
            lat: item.latitude,
            lng: item.longitude,
            expansionView: item.expansionView,
          });
        } else {
          const selected = item.marker.id === selectedMarkerId;
          pins.push({
            id: item.marker.id,
            color: overlayDotFillColor(showStreetTiles, item.marker.color),
            lat: item.marker.latitude,
            lng: item.marker.longitude,
            selected,
            radius: selected ? selectedPinDotRadius(pinZoom) : pinDotRadiusForZoom(pinZoom),
            issueType: item.marker.issueType,
            fillOpacity: overlayDotFillOpacity(showStreetTiles, selected),
          });
        }
      }
    }

    const parts = buildHeatPolygonParts(heatCells, geometryLod);
    const heatPolys = parts.map((entry) => {
      const isLit = entry.cell.count > 0;
      const stroke = heatPolygonStroke(entry.cell, safeView, isLit, heatPaintLayer);
      const fill = heatCellFillColor(entry.cell, isLit, 1);
      return {
        cellId: entry.cell.id,
        strokeColor: stroke.color,
        strokeWidth: stroke.width,
        dashArray: stroke.dashArray ?? null,
        fillColor: fill,
        fillOpacity: heatOverlayOpacity(entry.cell.count, heatFillReveal),
        rings: bridgeRings(entry.rings, bridgeEpsilon(heatPaintLayer)),
      };
    });
    const badges =
      !showStreetTiles && showHeatLabels
        ? heatCells
            .filter((c) => c.layer === "macro" && c.count > 0)
            .map((cell) => {
              const coord = macroLabelCoordinate(cell.id);
              return coord
                ? {
                    cellId: cell.id,
                    count: cell.count,
                    color: cell.color,
                    lat: coord.latitude,
                    lng: coord.longitude,
                  }
                : null;
            })
            .filter((x): x is NonNullable<typeof x> => x !== null)
        : [];
    return {
      showPins: showStreetTiles ? true : showPins,
      showStreetTiles,
      heatPolys,
      backdropHeat:
        heatPaintLayer === "macro"
          ? heatPolys.map((hp) => ({
              fillColor: hp.fillColor,
              fillOpacity: hp.fillOpacity,
              rings: hp.rings,
            }))
          : undefined,
      badges,
      clusters,
      pins,
      smoothFactor: 0,
    };
  }, [
    showPins,
    showStreetTiles,
    heatCells,
    heatFillReveal,
    geometryLod,
    heatPaintLayer,
    safeView,
    showHeatLabels,
    markers,
    selectedMarkerId,
    muniGen,
  ]);

  const inject = useCallback((script: string) => {
    webViewRef.current?.injectJavaScript(`${script};true;`);
  }, []);

  const landMask = null;

  useEffect(() => {
    if (!ready) return;
    inject(
      `window.__CR_MAP && window.__CR_MAP.setBase(${JSON.stringify({ outsideMask: landMask })})`,
    );
    inject(`window.__CR_MAP && window.__CR_MAP.setBorders({lines:[]})`);
  }, [ready, landMask, inject]);

  const lastStreetSnapKey = useRef<number | null>(null);
  const streetSnapRef = useRef({ instant: false, key: null as number | null });
  streetSnapRef.current = {
    instant: Boolean(focusTarget?.instant),
    key: focusTarget?.key ?? null,
  };
  useEffect(() => {
    if (!ready) return;
    const { instant, key } = streetSnapRef.current;
    const snap = instant && key != null && key !== lastStreetSnapKey.current;
    if (instant && key != null) lastStreetSnapKey.current = key;
    inject(
      `window.__CR_MAP && window.__CR_MAP.setStreetTiles(${showStreetTiles ? "true" : "false"}, ${snap ? "true" : "false"})`,
    );
  }, [ready, showStreetTiles, inject]);

  const placeLabels = useMemo(
    () =>
      areaLabelsForView(
        safeView,
        heatDisplayLayer,
        locale,
        mapSize.width,
        mapSize.height,
        countsByAreaId(heatCells),
      ).map((label) => ({
        id: label.id,
        text: label.text,
        lat: label.latitude,
        lng: label.longitude,
        opacity: label.opacity,
        fontSize: label.fontSize,
      })),
    [safeView, heatDisplayLayer, locale, mapSize.width, mapSize.height, heatCells, muniGen],
  );

  // Push heat/pin overlays.
  useEffect(() => {
    if (!ready) return;
    inject(`window.__CR_MAP && window.__CR_MAP.setOverlay(${JSON.stringify(overlayPayload)})`);
  }, [ready, overlayPayload, inject]);

  useEffect(() => {
    if (!ready) return;
    inject(`window.__CR_MAP && window.__CR_MAP.setLabels(${JSON.stringify(placeLabels)})`);
  }, [ready, placeLabels, inject]);

  // Initial & scope-change camera positioning.
  useEffect(() => {
    if (!ready) return;
    const isInitial = lastScopeKey.current === undefined;
    if (!isInitial && lastScopeKey.current === scopeKey) return;
    lastScopeKey.current = scopeKey ?? "__default__";
    const fit = fitCoordinates?.map((c) => [c.latitude, c.longitude] as [number, number]);
    inject(
      `window.__CR_MAP && window.__CR_MAP.flyTo(${JSON.stringify(targetView)}, ${JSON.stringify(fit ?? null)}, ${!isInitial})`,
    );
  }, [ready, scopeKey, targetView, fitCoordinates, inject]);

  // One-shot focusTarget fly-to (drill-down on heat cell / cluster).
  useEffect(() => {
    if (!ready || !focusTarget || lastFocusKey.current === focusTarget.key) return;
    lastFocusKey.current = focusTarget.key;
    const fit = focusTarget.fitCoordinates?.map(
      (c) => [c.latitude, c.longitude] as [number, number],
    );
    const instant = Boolean(focusTarget.instant);
    inject(
      `(function(){var m=window.__CR_MAP;if(!m)return;${
        instant
          ? `m.setStreetTiles(false,true);m.setOverlay(${JSON.stringify(overlayPayload)});`
          : ""
      }m.flyTo(${JSON.stringify(clampMapRegion(focusTarget.view))},${JSON.stringify(fit ?? null)},${!instant});})()`,
    );
  }, [ready, focusTarget, inject, overlayPayload]);

  useEffect(() => {
    if (!ready || !zoomCommand || lastZoomKey.current === zoomCommand.key) return;
    lastZoomKey.current = zoomCommand.key;
    inject(`window.__CR_MAP && window.__CR_MAP.zoomBy(${zoomCommand.delta})`);
  }, [ready, zoomCommand, inject]);

  useEffect(() => {
    if (!ready) return;
    if (!userLocation) {
      inject("window.__CR_MAP && window.__CR_MAP.setUser(null,null)");
      return;
    }
    inject(
      `window.__CR_MAP && window.__CR_MAP.setUser(${userLocation.latitude},${userLocation.longitude})`,
    );
  }, [ready, userLocation, inject]);

  useEffect(() => {
    setReady(false);
    setFailed(false);
  }, [mountKey]);

  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => setFailed(true), 12000);
    return () => clearTimeout(timer);
  }, [ready, mountKey]);

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      try {
        const msg = JSON.parse(event.nativeEvent.data) as
          | { type: "ready" }
          | { type: "gesture"; active: boolean; view?: MapRegionView }
          | { type: "view"; view: MapRegionView }
          | { type: "selectCell"; id: string }
          | { type: "selectCluster"; view: MapRegionView }
          | { type: "selectMarker"; id: string }
          | { type: "clearMarker" };

        if (msg.type === "ready") {
          setReady(true);
        } else if (msg.type === "gesture") {
          onGestureStateChange?.(msg.active);
          if (!msg.active && msg.view) {
            const settled = clampMapRegion(msg.view);
            lastReported.current = settled;
            onViewChange?.(settled);
          }
        } else if (msg.type === "view") {
          const next = clampMapRegion(msg.view);
          if (!mapRegionsEqual(lastReported.current, next)) {
            lastReported.current = next;
            onViewChange?.(next);
          }
        } else if (msg.type === "selectCell") {
          const cell = heatCellMap.get(msg.id);
          if (cell) onSelectCell?.(cell);
        } else if (msg.type === "selectCluster") {
          onSelectCluster?.(msg.view);
        } else if (msg.type === "selectMarker") {
          const marker = markerMap.get(msg.id);
          if (marker) onSelectMarker?.(marker);
        } else if (msg.type === "clearMarker") {
          if (selectedMarkerId) onSelectMarker?.(null);
        }
      } catch {
        // ignore malformed bridge message
      }
    },
    [
      heatCellMap,
      markerMap,
      selectedMarkerId,
      onGestureStateChange,
      onViewChange,
      onSelectCell,
      onSelectCluster,
      onSelectMarker,
      inject,
    ],
  );

  return (
    <View
      style={styles.container}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        const widthPx = Math.round(width);
        const heightPx = Math.round(height);
        if (widthPx < 2 || heightPx < 2) return;
        if (
          lastLayout.current &&
          Math.abs(lastLayout.current.width - widthPx) < 2 &&
          Math.abs(lastLayout.current.height - heightPx) < 2
        ) {
          return;
        }
        lastLayout.current = { width: widthPx, height: heightPx };
        setMapSize({ width: widthPx, height: heightPx });
        if (ready) inject("window.__CR_MAP && window.__CR_MAP.resize()");
      }}
    >
      <NativeWebView
        key={mountKey}
        ref={webViewRef}
        source={webSource}
        originWhitelist={["*"]}
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
        nestedScrollEnabled
        bounces={false}
        overScrollMode="never"
        setBuiltInZoomControls={false}
        setDisplayZoomControls={false}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        androidLayerType="hardware"
        style={styles.webview}
        onMessage={handleMessage}
        onError={() => setFailed(true)}
        onHttpError={() => setFailed(true)}
      />
      {!ready ? (
        <View style={styles.loading} pointerEvents="none">
          <Text style={styles.loadingText}>
            {failed ? t("dashboard.mapFailed") : t("dashboard.mapLoading")}
          </Text>
        </View>
      ) : null}
      {failed && !ready ? (
        <View style={styles.retryWrap} pointerEvents="box-none">
          <Text style={styles.retry} onPress={() => setMountKey((n) => n + 1)}>
            {t("dashboard.mapRetry")}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    backgroundColor: WEB_MAP_BACKGROUND,
  },
  webview: {
    flex: 1,
    backgroundColor: "#0b1220",
  },
  loading: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    color: "#94a3b8",
    fontSize: 14,
    fontWeight: "700",
  },
  retryWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 28,
    alignItems: "center",
  },
  retry: {
    color: "#f8fafc",
    backgroundColor: "#2563eb",
    overflow: "hidden",
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 16,
    fontWeight: "800",
  },
});
