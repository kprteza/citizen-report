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
  clusterDotRadius,
  clusterMarkers,
  leafletZoomFromView,
  pinDotRadiusForZoom,
} from "../../domain/mapClustering";
import {
  loadMunicipalitiesForPrefectures,
  loadPrefectureBoundaries,
  subscribeMunicipalityBoundaries,
  subscribePrefectureBoundaries,
} from "../../regions/boundaries";
import { areaLabelsForView, countsByAreaId } from "./areaLabels";
import { buildHeatPolygonParts } from "./heatMapPolygons";
import { clampMapRegion, mapRegionsEqual, sanitizeMapRegion } from "./japanMapLimits";
import { geometryLodForHeatLayer, resolveHeatDisplayLayer } from "./mapBorderRender";
import { WEB_MAP_BACKGROUND } from "./minimalMapStyle";
import {
  dotsToGeoJSON,
  heatPartsToGeoJSON,
  iconsToGeoJSON,
  bootMacroFillById,
  issueIconColor,
  issueIconImageId,
  labelsToGeoJSON,
  municipalityDotsFromHeat,
  municipalityPrefecturesNeeded,
} from "../../../../packages/map/src/index";
import type { HeatCellView, MapMarker, MapRegionView, ReportMapProps } from "./types";
import { MAPLIBRE_HTML } from "./maplibreWebViewHtml";
import { appendPayloadScript, payloadChunks } from "./maplibreInject";
import { MAPLIBRE_CDN_URL } from "../../../../packages/map/src/maplibreStyle";

type MapLibreHostProps = ReportMapProps & { onEngineFallback?: () => void };

export default function MapLibreReportMap({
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
  onEngineFallback,
}: MapLibreHostProps) {
  const { t } = useTranslation();
  const webViewRef = useRef<WebView>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [mountKey, setMountKey] = useState(0);
  const webSource = useMemo(
    () => ({ html: MAPLIBRE_HTML, baseUrl: "https://citizen-report-japan.com" }),
    [],
  );
  const bootHeat = useMemo(() => bootMacroFillById(heatCells), [heatCells]);
  const bootHeatRef = useRef(bootHeat);
  bootHeatRef.current = bootHeat;
  const lastFocusKey = useRef<number | null>(null);
  const lastZoomKey = useRef<number | null>(null);
  const lastLayout = useRef<{ width: number; height: number } | null>(null);
  const [mapSize, setMapSize] = useState({ width: 0, height: 0 });
  const lastScopeKey = useRef<string | undefined>(undefined);
  const lastReported = useRef<MapRegionView>(sanitizeMapRegion(view));
  const injectedRef = useRef(false);
  const t0Ref = useRef(Date.now());
  const overlayMarkedRef = useRef(false);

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
    t0Ref.current = Date.now();
    overlayMarkedRef.current = false;
    console.log("[citizen-map] webview mount", { t: 0 });
    const unsubMuni = subscribeMunicipalityBoundaries(() => setMuniGen((n) => n + 1));
    const unsubPref = subscribePrefectureBoundaries(() => setMuniGen((n) => n + 1));
    return () => {
      unsubMuni();
      unsubPref();
    };
  }, []);
  useEffect(() => {
    if (!ready) return;
    const idle = setTimeout(() => {
      void loadPrefectureBoundaries();
    }, 0);
    return () => clearTimeout(idle);
  }, [ready]);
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
    const heatDots =
      showPins && !showStreetTiles ? municipalityDotsFromHeat(heatCells, pinZoom) : [];
    const items = showPins
      ? clusterMarkers(markers, safeView, { cluster: !showStreetTiles && heatDots.length === 0 })
      : [];
    const dots =
      showPins && !showStreetTiles
        ? heatDots.length
          ? heatDots
          : items.map((item) =>
              item.kind === "cluster"
                ? {
                    id: item.id,
                    latitude: item.latitude,
                    longitude: item.longitude,
                    radius: clusterDotRadius(item.count, pinZoom),
                    kind: "cluster" as const,
                    expansionLatitude: item.expansionView.latitude,
                    expansionLongitude: item.expansionView.longitude,
                    expansionLatitudeDelta: item.expansionView.latitudeDelta,
                    expansionLongitudeDelta: item.expansionView.longitudeDelta,
                  }
                : {
                    id: item.marker.id,
                    latitude: item.marker.latitude,
                    longitude: item.marker.longitude,
                    radius: pinDotRadiusForZoom(pinZoom),
                    kind: "pin" as const,
                    expansionLatitude: item.marker.latitude,
                    expansionLongitude: item.marker.longitude,
                  },
            )
        : [];
    const icons = showStreetTiles
      ? items
          .filter((item): item is Extract<typeof item, { kind: "pin" }> => item.kind === "pin")
          .map((item) => ({
            id: item.marker.id,
            latitude: item.marker.latitude,
            longitude: item.marker.longitude,
            icon: issueIconImageId(item.marker.issueType, item.marker.id === selectedMarkerId),
            selected: item.marker.id === selectedMarkerId,
          }))
      : [];
    const heatForOverlay =
      heatPaintLayer === "macro" ? heatCells.filter((cell) => cell.layer === "macro") : heatCells;
    const parts = buildHeatPolygonParts(heatForOverlay, geometryLod);
    return {
      heat: heatPartsToGeoJSON(parts, heatFillReveal),
      dots: dotsToGeoJSON(dots),
      icons: iconsToGeoJSON(icons),
      pins: showStreetTiles
        ? icons.map((icon) => {
            const marker = markerMap.get(icon.id);
            return {
              issueType: marker?.issueType ?? "accident",
              color: issueIconColor(marker?.issueType ?? "accident", marker?.color),
            };
          })
        : [],
      showStreetTiles,
    };
  }, [
    showPins,
    showStreetTiles,
    heatCells,
    heatPaintLayer,
    heatFillReveal,
    geometryLod,
    safeView,
    markers,
    selectedMarkerId,
    markerMap,
    muniGen,
  ]);

  const inject = useCallback((script: string) => {
    webViewRef.current?.injectJavaScript(`${script};true;`);
  }, []);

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
      labelsToGeoJSON(
        areaLabelsForView(
          safeView,
          heatDisplayLayer,
          locale,
          mapSize.width,
          mapSize.height,
          countsByAreaId(heatCells),
        ),
      ),
    [safeView, heatDisplayLayer, locale, mapSize.width, mapSize.height, heatCells, muniGen],
  );

  useEffect(() => {
    inject(`window.__CR_SET_BOOT_HEAT && window.__CR_SET_BOOT_HEAT(${JSON.stringify(bootHeat)})`);
  }, [bootHeat, inject]);

  useEffect(() => {
    if (!ready) return;
    inject(`window.__CR_MAP && window.__CR_MAP.setOverlay(${JSON.stringify(overlayPayload)})`);
    if (!overlayMarkedRef.current && overlayPayload.heat.features.length) {
      overlayMarkedRef.current = true;
      console.log("[citizen-map] first overlay inject", {
        t: Date.now() - t0Ref.current,
        heat: overlayPayload.heat.features.length,
      });
    }
  }, [ready, overlayPayload, inject]);

  useEffect(() => {
    if (!ready) return;
    inject(`window.__CR_MAP && window.__CR_MAP.setLabels(${JSON.stringify(placeLabels)})`);
  }, [ready, placeLabels, inject]);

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

  useEffect(() => {
    if (!ready || !focusTarget || lastFocusKey.current === focusTarget.key) return;
    lastFocusKey.current = focusTarget.key;
    const fit = focusTarget.fitCoordinates?.map(
      (c) => [c.latitude, c.longitude] as [number, number],
    );
    const instant = Boolean(focusTarget.instant);
    inject(
      `(function(){var m=window.__CR_MAP;if(!m)return;${
        instant ? `m.setStreetTiles(false,true);m.setOverlay(${JSON.stringify(overlayPayload)});` : ""
      }m.flyTo(${JSON.stringify(clampMapRegion(focusTarget.view))},${JSON.stringify(fit ?? null)},${!instant});})()`,
    );
  }, [ready, focusTarget, inject, overlayPayload]);

  useEffect(() => {
    if (!ready || !zoomCommand || lastZoomKey.current === zoomCommand.key) return;
    lastZoomKey.current = zoomCommand.key;
    inject(`window.__CR_MAP && window.__CR_MAP.zoomBy(${zoomCommand.delta})`);
  }, [ready, zoomCommand, inject]);

  const lastUserKey = useRef<string>("");
  useEffect(() => {
    if (!ready || !userLocation) return;
    const key = `${userLocation.latitude},${userLocation.longitude}`;
    if (key === lastUserKey.current) return;
    lastUserKey.current = key;
    inject(
      `window.__CR_MAP && window.__CR_MAP.setUser(${userLocation.latitude},${userLocation.longitude})`,
    );
  }, [ready, userLocation, inject]);

  useEffect(() => {
    setReady(false);
    setFailed(false);
    injectedRef.current = false;
  }, [mountKey]);

  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => {
      setFailed(true);
      onEngineFallback?.();
    }, 16000);
    return () => clearTimeout(timer);
  }, [ready, mountKey, onEngineFallback]);

  const injectBundledMapLibre = useCallback(() => {
    console.log("[citizen-map] injecting bundled MapLibre", { t: Date.now() - t0Ref.current });
    void import("./maplibreJs").then(({ MAPLIBRE_JS }) => {
      const chunks = payloadChunks(MAPLIBRE_JS);
      chunks.forEach((chunk, index) => {
        const append = appendPayloadScript("__CR_ML_SRC", chunk);
        if (index < chunks.length - 1) {
          inject(append);
          return;
        }
        inject(`
          ${append};
          (function(){
            try {
              if (window.__CR_MARK) window.__CR_MARK("inject-eval");
              (0,eval)(window.__CR_ML_SRC);
              window.__CR_ML_SRC = "";
              if (!window.maplibregl) throw new Error("maplibre eval produced no global");
              if (typeof window.__CR_START !== "function") throw new Error("map bootstrap missing");
              window.__CR_START();
            } catch (e) {
              var message = e && e.message ? e.message : String(e);
              if (window.ReactNativeWebView) {
                window.ReactNativeWebView.postMessage(JSON.stringify({ type: "init-failed", message: message }));
              }
            }
          })()
        `);
      });
    });
  }, [inject]);

  const startMapLibre = useCallback(() => {
    if (injectedRef.current) return;
    injectedRef.current = true;
    console.log("[citizen-map] onLoadEnd", { t: Date.now() - t0Ref.current });
    inject(`window.__CR_SET_BOOT_HEAT && window.__CR_SET_BOOT_HEAT(${JSON.stringify(bootHeatRef.current)})`);
    inject(`
      (function(){
        if (window.__CR_MARK) window.__CR_MARK("onLoadEnd");
        if (window.maplibregl && typeof window.__CR_START === "function") {
          window.__CR_START();
          return;
        }
        var done = false;
        function fail() {
          if (done) return;
          done = true;
          s.onload = null;
          s.onerror = null;
          try { s.remove(); } catch (e) {}
          if (window.ReactNativeWebView) {
            window.ReactNativeWebView.postMessage(JSON.stringify({ type: "need-inject" }));
          }
        }
        var s = document.createElement("script");
        s.src = ${JSON.stringify(MAPLIBRE_CDN_URL)};
        s.onload = function() {
          if (done) return;
          done = true;
          if (window.__CR_MARK) window.__CR_MARK("cdn");
          if (typeof window.__CR_START === "function") window.__CR_START();
        };
        s.onerror = fail;
        document.head.appendChild(s);
        setTimeout(function() { if (!window.maplibregl) fail(); }, 4000);
      })()
    `);
  }, [inject]);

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
          | { type: "clearMarker" }
          | { type: "webgl-unavailable" }
          | { type: "init-failed"; message?: string }
          | { type: "need-inject" }
          | { type: "timing"; mark?: string; t?: number }
          | { type: "error"; message?: string; source?: string; line?: number; col?: number };

        if (msg.type === "error") {
          console.error("[citizen-map] webview", msg.source || "page", msg.message, msg.line, msg.col);
        } else if (msg.type === "timing") {
          console.log("[citizen-map] timing", msg.mark, msg.t);
        } else if (msg.type === "need-inject") {
          injectBundledMapLibre();
        } else if (msg.type === "webgl-unavailable") {
          console.error("[citizen-map] WebGL unavailable; falling back to Leaflet");
          onEngineFallback?.();
        } else if (msg.type === "init-failed") {
          console.error("[citizen-map] MapLibre init failed", msg.message);
          onEngineFallback?.();
        } else if (msg.type === "ready") {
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
      onEngineFallback,
      injectBundledMapLibre,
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
        allowFileAccess
        allowUniversalAccessFromFileURLs
        mixedContentMode="always"
        setSupportMultipleWindows={false}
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
        onLoadEnd={startMapLibre}
        onMessage={handleMessage}
        onError={() => {
          console.error("[citizen-map] WebView onError");
          setFailed(true);
        }}
        onHttpError={() => {
          console.error("[citizen-map] WebView onHttpError");
          setFailed(true);
        }}
      />
      {failed && !ready ? (
        <View style={styles.loading} pointerEvents="none">
          <Text style={styles.loadingText}>{t("dashboard.mapFailed")}</Text>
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
    backgroundColor: "#0c121f",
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
