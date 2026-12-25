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
  loadAllMunicipalityBoundaries,
  loadPrefectureBoundaries,
  subscribeMunicipalityBoundaries,
  subscribePrefectureBoundaries,
} from "../../regions/boundaries";
import { areaLabelsForView, countsByAreaId } from "./areaLabels";
import { clampMapRegion, mapRegionsEqual, sanitizeMapRegion } from "./japanMapLimits";
import { resolveHeatDisplayLayer } from "./mapBorderRender";
import { WEB_MAP_BACKGROUND } from "./minimalMapStyle";
import {
  buildLiveTierPayload,
  dotsToGeoJSON,
  heatCountStateMap,
  heatCountsAreReady,
  heatLayerFillMeshGeoJSON,
  iconsToGeoJSON,
  issueIconColor,
  issueIconImageId,
  labelsToGeoJSON,
  reportDotsFromMarkers,
} from "../../../../packages/map/src/index";
import type { HeatCellView, MapMarker, MapRegionView, ReportMapProps } from "./types";
import { MAPLIBRE_HTML } from "./maplibreWebViewHtml";
import { MAPLIBRE_INJECT_CHUNK, appendPayloadScript, payloadChunks } from "./maplibreInject";

type MapLibreHostProps = ReportMapProps & { onEngineFallback?: () => void };

export default function MapLibreReportMap({
  view,
  lodView: _lodView,
  recenterView,
  fitCoordinates,
  focusTarget,
  markers,
  heatCells = [],
  heatBank,
  heatFillReveal: _heatFillReveal = 1,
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
  const lastFocusKey = useRef<number | null>(null);
  const lastZoomKey = useRef<number | null>(null);
  const lastLayout = useRef<{ width: number; height: number } | null>(null);
  const [mapSize, setMapSize] = useState({ width: 0, height: 0 });
  const lastScopeKey = useRef<string | undefined>(undefined);
  const lastReported = useRef<MapRegionView>(sanitizeMapRegion(view));
  const injectedRef = useRef(false);
  const t0Ref = useRef(Date.now());
  const overlayMarkedRef = useRef(false);
  const meshSent = useRef({ macro: false, prefecture: false, municipality: false });
  const [macroPainted, setMacroPainted] = useState(false);
  const [detailPriority, setDetailPriority] = useState(false);
  const detailPriorityRef = useRef(false);
  detailPriorityRef.current = detailPriority;
  const detailStageRef = useRef<0 | 1 | 2>(0);
  const pendingInjectTimers = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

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
    meshSent.current = { macro: false, prefecture: false, municipality: false };
    detailStageRef.current = 0;
    console.log("[citizen-map] webview mount", { t: 0 });
    const unsubMuni = subscribeMunicipalityBoundaries(() => setMuniGen((n) => n + 1));
    const unsubPref = subscribePrefectureBoundaries(() => setMuniGen((n) => n + 1));
    return () => {
      unsubMuni();
      unsubPref();
      for (const id of pendingInjectTimers.current) clearTimeout(id);
      pendingInjectTimers.current.clear();
    };
  }, []);

  useEffect(() => {
    if (heatPaintLayer !== "macro" || showStreetTiles || zoomCommand) {
      setDetailPriority(true);
    }
  }, [heatPaintLayer, showStreetTiles, zoomCommand]);

  // Fallback so detail boundaries still pre-warm on first-ever cold boot even if
  // the initial rollup network response takes >450ms.
  useEffect(() => {
    if (!ready || macroPainted) return;
    const timer = setTimeout(() => setMacroPainted(true), 450);
    return () => clearTimeout(timer);
  }, [ready, macroPainted]);

  // Phase 2: defer heavy TopoJSON decoding until after macro has painted (or immediately on zoom).
  useEffect(() => {
    if (!ready || (!macroPainted && !detailPriority)) return;
    if (detailStageRef.current >= 1) return;
    detailStageRef.current = 1;
    let cancelled = false;
    const delay = detailPriorityRef.current ? 0 : 80;
    const timer = setTimeout(() => {
      if (cancelled) return;
      void loadPrefectureBoundaries().then(() => {
        if (cancelled) return;
        const muniDelay = detailPriorityRef.current ? 0 : 240;
        const muniTimer = setTimeout(() => {
          if (cancelled || detailStageRef.current >= 2) return;
          detailStageRef.current = 2;
          void loadAllMunicipalityBoundaries();
        }, muniDelay);
        pendingInjectTimers.current.add(muniTimer);
      });
    }, delay);
    pendingInjectTimers.current.add(timer);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      pendingInjectTimers.current.delete(timer);
    };
  }, [ready, macroPainted, detailPriority]);

  const heatBankCells = useMemo(() => {
    if (heatBank) return heatBank;
    return {
      macro: heatCells.filter((cell) => cell.layer === "macro"),
      prefecture: heatCells.filter((cell) => cell.layer === "prefecture"),
      municipality: heatCells.filter((cell) => cell.layer === "municipality"),
    };
  }, [heatBank, heatCells]);

  const heatCellMap = useMemo(() => {
    const map = new Map<string, HeatCellView>();
    for (const c of heatCells) map.set(c.id, c);
    for (const c of heatBankCells.macro) map.set(c.id, c);
    for (const c of heatBankCells.prefecture) map.set(c.id, c);
    for (const c of heatBankCells.municipality) map.set(c.id, c);
    return map;
  }, [heatCells, heatBankCells]);

  const markerMap = useMemo(() => {
    const map = new Map<string, MapMarker>();
    for (const m of markers) map.set(m.id, m);
    return map;
  }, [markers]);

  const overlayPayload = useMemo(() => {
    const icons = showPins
      ? markers.map((marker) => ({
          id: marker.id,
          latitude: marker.latitude,
          longitude: marker.longitude,
          icon: issueIconImageId(marker.issueType, marker.id === selectedMarkerId),
          selected: marker.id === selectedMarkerId,
        }))
      : [];
    return {
      dots: showPins ? reportDotsFromMarkers(markers) : dotsToGeoJSON([]),
      icons: iconsToGeoJSON(icons),
      pins: showPins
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
  }, [showPins, showStreetTiles, markers, selectedMarkerId, markerMap]);

  const inject = useCallback((script: string) => {
    webViewRef.current?.injectJavaScript(`${script};true;`);
  }, []);

  const injectJson = useCallback(
    (
      globalName: string,
      json: string,
      after: string,
      pace?: { chunksPerTick: number; intervalMs: number },
    ) => {
      const chunks = payloadChunks(json);
      const finalize = `(function(){try{var d=JSON.parse(window.${globalName}||"null");window.${globalName}="";${after}}catch(e){}})()`;
      if (!pace || detailPriorityRef.current || chunks.length <= pace.chunksPerTick) {
        for (const chunk of chunks) inject(appendPayloadScript(globalName, chunk));
        inject(finalize);
        return;
      }
      let offset = 0;
      const step = () => {
        const batch = detailPriorityRef.current ? chunks.length - offset : pace.chunksPerTick;
        const end = Math.min(chunks.length, offset + batch);
        for (; offset < end; offset++) {
          inject(appendPayloadScript(globalName, chunks[offset]!));
        }
        if (offset >= chunks.length) {
          inject(finalize);
          return;
        }
        const id = setTimeout(() => {
          pendingInjectTimers.current.delete(id);
          step();
        }, pace.intervalMs);
        pendingInjectTimers.current.add(id);
      };
      step();
    },
    [inject],
  );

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
    if (!ready) return;
    const json = JSON.stringify(buildLiveTierPayload());
    if (json.length > MAPLIBRE_INJECT_CHUNK) {
      console.error("[citizen-map] live payload exceeds Binder inject limit", json.length);
      return;
    }
    inject(`window.__CR_MAP && window.__CR_MAP.setLivePayload(${json})`);
  }, [ready, muniGen, inject]);

  useEffect(() => {
    if (!ready) return;
    const send = (
      layer: "macro" | "prefecture" | "municipality",
      minFeatures: number,
      pace?: { chunksPerTick: number; intervalMs: number },
    ) => {
      if (meshSent.current[layer]) return;
      const fc = heatLayerFillMeshGeoJSON(layer);
      if (fc.features.length < minFeatures) return;
      meshSent.current[layer] = true;
      injectJson(
        `__CR_MESH_${layer}`,
        JSON.stringify(fc),
        `window.__CR_MAP&&window.__CR_MAP.setHeatMesh(${JSON.stringify(layer)},d)`,
        pace,
      );
    };
    send("macro", 1);
    if (macroPainted || detailPriority) {
      send("prefecture", 40, { chunksPerTick: 2, intervalMs: 24 });
      send("municipality", 1800, { chunksPerTick: 2, intervalMs: 32 });
    }
  }, [ready, muniGen, macroPainted, detailPriority, injectJson]);

  useEffect(() => {
    if (!ready) return;
    inject(
      `window.__CR_MAP&&window.__CR_MAP.setHeatCounts("macro",${JSON.stringify(heatCountStateMap(heatBankCells.macro))},${heatCountsAreReady(heatBankCells.macro)})`,
    );
    inject(
      `window.__CR_MAP&&window.__CR_MAP.setHeatCounts("prefecture",${JSON.stringify(heatCountStateMap(heatBankCells.prefecture))},${heatCountsAreReady(heatBankCells.prefecture)})`,
    );
    inject(
      `window.__CR_MAP&&window.__CR_MAP.setHeatCounts("municipality",${JSON.stringify(heatCountStateMap(heatBankCells.municipality))},${heatCountsAreReady(heatBankCells.municipality)})`,
    );
  }, [ready, heatBankCells, inject]);

  useEffect(() => {
    if (!ready) return;
    inject(`window.__CR_MAP && window.__CR_MAP.setOverlay(${JSON.stringify(overlayPayload)})`);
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
    setMacroPainted(false);
    setDetailPriority(false);
    setFailed(false);
    injectedRef.current = false;
    lastUserKey.current = "";
    meshSent.current = { macro: false, prefecture: false, municipality: false };
    detailStageRef.current = 0;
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
              if (!window.maplibregl) (0,eval)(window.__CR_ML_SRC);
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
    inject(
      `(function(){if(window.__CR_MARK)window.__CR_MARK("onLoadEnd");if(window.maplibregl&&typeof window.__CR_START==="function"){window.__CR_START();}})()`,
    );
    injectBundledMapLibre();
  }, [inject, injectBundledMapLibre]);

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      try {
        const msg = JSON.parse(event.nativeEvent.data) as
          | { type: "ready" }
          | { type: "macro-painted" }
          | { type: "user-zooming" }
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
        } else if (msg.type === "macro-painted") {
          setMacroPainted(true);
        } else if (msg.type === "user-zooming") {
          setDetailPriority(true);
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
