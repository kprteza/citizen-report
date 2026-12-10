import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type Ref } from "react";
import { StyleSheet, View } from "react-native";
import WebView, { type WebViewMessageEvent, type WebViewProps } from "react-native-webview";

const NativeWebView = WebView as unknown as ComponentType<
  WebViewProps & { ref?: Ref<WebView> }
>;
import { clusterMarkers } from "../../domain/mapClustering";
import { macroLabelCoordinate } from "../../regions/boundaries";
import {
  prefectureBorderLineRings,
  prefectureFillEntries,
} from "../../regions/boundaries/prefectureDisplay";
import { heatCellFillColor } from "./heatFillStyle";
import { buildHeatPolygonParts } from "./heatMapPolygons";
import {
  clampMapRegion,
  JAPAN_GEO_BOUNDS,
  japanMinZoomLevel,
  mapRegionNeedsSnap,
  mapRegionsEqual,
  outsideJapanMaskLeafletRings,
  OUTSIDE_MASK_COLOR,
  OUTSIDE_MASK_FILL_OPACITY,
  sanitizeMapRegion,
} from "./japanMapLimits";
import {
  geometryLodForHeatLayer,
  heatPolygonStroke,
  prefectureBorderDisplay,
  resolveHeatDisplayLayer,
} from "./mapBorderRender";
import { WEB_MAP_BACKGROUND } from "./minimalMapStyle";
import type { HeatCellView, MapMarker, MapRegionView, ReportMapProps } from "./types";

const LEAFLET_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<style>
  html, body, #map {
    margin: 0; padding: 0; width: 100%; height: 100%;
    background: ${WEB_MAP_BACKGROUND};
    overflow: hidden;
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
  }
  .leaflet-container { background: ${WEB_MAP_BACKGROUND}; }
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
  .cr-cluster-badge {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 32px;
    height: 32px;
    padding: 0 6px;
    border-radius: 999px;
    color: #fff;
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 12px;
    font-weight: 800;
    border: 2px solid #fff;
    transform: translate(-50%, -50%);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.45);
  }
</style>
</head>
<body>
<div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
(function() {
  function post(msg) {
    if (window.ReactNativeWebView) {
      window.ReactNativeWebView.postMessage(JSON.stringify(msg));
    }
  }

  var map = L.map("map", {
    center: [36.2, 138.2],
    zoom: ${japanMinZoomLevel()},
    minZoom: ${japanMinZoomLevel()},
    maxZoom: 17,
    maxBounds: [
      [${JAPAN_GEO_BOUNDS.minLat - 2}, ${JAPAN_GEO_BOUNDS.minLng - 2}],
      [${JAPAN_GEO_BOUNDS.maxLat + 2}, ${JAPAN_GEO_BOUNDS.maxLng + 2}]
    ],
    maxBoundsViscosity: 0.3,
    zoomSnap: 0,
    zoomControl: false,
    attributionControl: false,
    preferCanvas: true,
    tap: true
  });

  var renderer = L.canvas({ padding: 0.5 });

  var tileLayer = L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
    subdomains: "abcd",
    maxZoom: 19,
    opacity: 0.65
  });
  var tilesVisible = false;

  var baseGroup = L.layerGroup().addTo(map);
  var borderGroup = L.layerGroup().addTo(map);
  var overlayGroup = L.layerGroup().addTo(map);

  var programmatic = false;
  var programmaticTimer = null;

  function setProgrammatic(ms) {
    programmatic = true;
    if (programmaticTimer) clearTimeout(programmaticTimer);
    programmaticTimer = setTimeout(function() { programmatic = false; }, ms);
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

  map.on("movestart zoomstart", function() {
    if (!programmatic) post({ type: "gesture", active: true });
  });

  map.on("moveend zoomend", function() {
    if (!programmatic) {
      post({ type: "gesture", active: false });
      post({ type: "view", view: currentView() });
    }
  });

  map.on("click", function() {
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
            fillColor: "#475569",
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

      if (data.showPins && !tilesVisible) {
        tileLayer.addTo(map);
        tileLayer.bringToBack();
        tilesVisible = true;
      } else if (!data.showPins && tilesVisible) {
        map.removeLayer(tileLayer);
        tilesVisible = false;
      }

      if (!data.showPins && data.heatPolys) {
        for (var i = 0; i < data.heatPolys.length; i++) {
          (function(hp) {
            var poly = L.polygon(hp.rings, {
              renderer: renderer,
              color: hp.strokeColor,
              weight: hp.strokeWidth,
              fillColor: hp.fillColor,
              fillOpacity: 1,
              interactive: true
            }).addTo(overlayGroup);
            poly.on("click", function(e) {
              L.DomEvent.stopPropagation(e);
              post({ type: "selectCell", id: hp.cellId });
            });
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
            var icon = L.divIcon({
              className: "",
              html: '<div class="cr-cluster-badge" style="background:' + c.color + '">' + c.count + '</div>',
              iconSize: [0, 0]
            });
            var m = L.marker([c.lat, c.lng], { icon: icon }).addTo(overlayGroup);
            m.on("click", function(e) {
              L.DomEvent.stopPropagation(e);
              post({ type: "selectCluster", view: c.expansionView });
            });
          })(data.clusters[k]);
        }
      }

      if (data.showPins && data.pins) {
        for (var p = 0; p < data.pins.length; p++) {
          (function(pin) {
            var cm = L.circleMarker([pin.lat, pin.lng], {
              renderer: renderer,
              radius: pin.selected ? 12 : 9,
              color: "#ffffff",
              weight: pin.selected ? 3 : 1.5,
              fillColor: pin.color,
              fillOpacity: 0.95
            }).addTo(overlayGroup);
            cm.on("click", function(e) {
              L.DomEvent.stopPropagation(e);
              post({ type: "selectMarker", id: pin.id });
            });
          })(data.pins[p]);
        }
      }
    },

    flyTo: function(view, fitCoords, animate) {
      setProgrammatic(animate ? 650 : 250);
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
export default function ReportMap({
  view,
  lodView,
  recenterView,
  fitCoordinates,
  focusTarget,
  markers,
  heatCells = [],
  heatTier,
  showPins,
  showHeatLabels = false,
  selectedMarkerId,
  onSelectMarker,
  onSelectCell,
  onSelectCluster,
  onGestureStateChange,
  onViewChange,
  scopeKey,
}: ReportMapProps) {
  const webViewRef = useRef<WebView>(null);
  const [ready, setReady] = useState(false);
  const lastFocusKey = useRef<number | null>(null);
  const lastScopeKey = useRef<string | undefined>(undefined);
  const lastReported = useRef<MapRegionView>(sanitizeMapRegion(view));

  const safeView = sanitizeMapRegion(view);
  const targetView = sanitizeMapRegion(recenterView ?? view);
  const effectiveLodView = sanitizeMapRegion(lodView ?? view);

  const heatDisplayLayer = useMemo(
    () => (showPins ? "pins" : (heatTier ?? resolveHeatDisplayLayer(showPins, heatCells))),
    [showPins, heatTier, heatCells],
  );
  const prefBorderDisplay = useMemo(
    () => prefectureBorderDisplay(effectiveLodView, heatDisplayLayer),
    [effectiveLodView, heatDisplayLayer],
  );
  const geometryLod = useMemo(
    () => geometryLodForHeatLayer(heatDisplayLayer),
    [heatDisplayLayer],
  );

  const outsideMask = useMemo(
    () =>
      outsideJapanMaskLeafletRings().map((ring) =>
        ring.map((p) => [p.latitude, p.longitude] as [number, number]),
      ),
    [],
  );

  const prefFills = useMemo(
    () =>
      prefectureFillEntries(prefBorderDisplay.lod).flatMap((entry) =>
        entry.rings.map((ring) =>
          ring.map((p) => [p.latitude, p.longitude] as [number, number]),
        ),
      ),
    [prefBorderDisplay.lod],
  );

  const prefLines = useMemo(
    () =>
      prefectureBorderLineRings(prefBorderDisplay.lod).map((line) =>
        line.map((p) => [p.latitude, p.longitude] as [number, number]),
      ),
    [prefBorderDisplay.lod],
  );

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
    if (!showPins) {
      const parts = buildHeatPolygonParts(heatCells, geometryLod);
      const heatPolys = parts.map((entry) => {
        const isLit = entry.cell.count > 0;
        const stroke = heatPolygonStroke(entry.cell, safeView, isLit, heatDisplayLayer);
        const fill = heatCellFillColor(entry.cell, isLit, 1);
        return {
          cellId: entry.cell.id,
          strokeColor: stroke.color,
          strokeWidth: stroke.width,
          fillColor: fill,
          rings: entry.rings.map((ring) =>
            ring.map((p) => [p.latitude, p.longitude] as [number, number]),
          ),
        };
      });
      const badges = showHeatLabels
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
      return { showPins: false, heatPolys, badges, clusters: [], pins: [] };
    }

    const items = clusterMarkers(markers, safeView);
    const clusters: {
      count: number;
      color: string;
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
    }[] = [];
    for (const item of items) {
      if (item.kind === "cluster") {
        clusters.push({
          count: item.count,
          color: item.color,
          lat: item.latitude,
          lng: item.longitude,
          expansionView: item.expansionView,
        });
      } else {
        pins.push({
          id: item.marker.id,
          color: item.marker.color,
          lat: item.marker.latitude,
          lng: item.marker.longitude,
          selected: item.marker.id === selectedMarkerId,
        });
      }
    }
    return { showPins: true, heatPolys: [], badges: [], clusters, pins };
  }, [
    showPins,
    heatCells,
    geometryLod,
    heatDisplayLayer,
    safeView,
    showHeatLabels,
    markers,
    selectedMarkerId,
  ]);

  const inject = useCallback((script: string) => {
    webViewRef.current?.injectJavaScript(`${script};true;`);
  }, []);

  // Push base prefecture fills whenever ready or LOD changes.
  useEffect(() => {
    if (!ready) return;
    inject(`window.__CR_MAP && window.__CR_MAP.setBase(${JSON.stringify({ outsideMask, prefFills })})`);
  }, [ready, outsideMask, prefFills, inject]);

  // Push prefecture border lines whenever ready or LOD/style changes.
  useEffect(() => {
    if (!ready) return;
    inject(
      `window.__CR_MAP && window.__CR_MAP.setBorders(${JSON.stringify({
        lines: prefLines,
        color: prefBorderDisplay.strokeColor,
        weight: prefBorderDisplay.strokeWidth,
      })})`,
    );
  }, [ready, prefLines, prefBorderDisplay.strokeColor, prefBorderDisplay.strokeWidth, inject]);

  // Push heat/pin overlays.
  useEffect(() => {
    if (!ready) return;
    inject(`window.__CR_MAP && window.__CR_MAP.setOverlay(${JSON.stringify(overlayPayload)})`);
  }, [ready, overlayPayload, inject]);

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
    inject(
      `window.__CR_MAP && window.__CR_MAP.flyTo(${JSON.stringify(clampMapRegion(focusTarget.view))}, ${JSON.stringify(fit ?? null)}, true)`,
    );
  }, [ready, focusTarget, inject]);

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      try {
        const msg = JSON.parse(event.nativeEvent.data) as
          | { type: "ready" }
          | { type: "gesture"; active: boolean }
          | { type: "view"; view: MapRegionView }
          | { type: "selectCell"; id: string }
          | { type: "selectCluster"; view: MapRegionView }
          | { type: "selectMarker"; id: string }
          | { type: "clearMarker" };

        if (msg.type === "ready") {
          setReady(true);
        } else if (msg.type === "gesture") {
          onGestureStateChange?.(msg.active);
        } else if (msg.type === "view") {
          const next = clampMapRegion(msg.view);
          if (mapRegionNeedsSnap(msg.view, next)) {
            inject(`window.__CR_MAP && window.__CR_MAP.flyTo(${JSON.stringify(next)}, null, true)`);
          }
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
    <View style={styles.container}>
      <NativeWebView
        ref={webViewRef}
        source={{ html: LEAFLET_HTML, baseUrl: "https://citizen-report-japan.com" }}
        originWhitelist={["*"]}
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        style={styles.webview}
        onMessage={handleMessage}
      />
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
    backgroundColor: WEB_MAP_BACKGROUND,
  },
});
