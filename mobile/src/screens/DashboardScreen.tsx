import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Animated,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import ReportMap from "../components/map/ReportMap";
import { useHeatOverlayTransition } from "../hooks/useHeatOverlayTransition";
import { mapLog } from "../components/map/mapDebug";
import type {
  HeatCellView,
  MapFocusTarget,
  MapMarker,
  MapRegionView,
} from "../components/map/types";
import { LayerSelector, type LayerValue } from "../components/LayerSelector";
import { AdBanner } from "../components/AdBanner";
import { useLocale } from "../i18n/LocaleProvider";
import { fetchHeatMap, fetchReports, type HeatMapCell, type MapReport } from "../api/reportClient";
import { clientConfig } from "../config";
import { reportError } from "../errors/reportError";
import {
  DENSITY_BUCKETS,
  effectiveHeatLayer,
  heatAggregatesFromReports,
  heatCellsFromAggregates,
  heatLayerForView,
  heatQueryKey,
  resolveHeatAggregatesForLayer,
  nextHeatLayer,
  nextPinMode,
  type HeatCellLayer,
  PIN_MODE_ON_MAX_SQ_KM,
  viewportAreaSqKm,
} from "../domain/mapDensity";
import { areaName } from "../components/map/areaLabels";
import {
  bboxContains,
  bboxOfView,
  paddedBboxOfView,
  type Bbox,
} from "../domain/mapViewportCache";
import { hasPannedFromScope } from "../domain/mapBreadcrumb";
import { ReportDetailSheet } from "../components/map/ReportDetailSheet";
import { MAP_ZOOM_BUTTON_DELTA } from "../components/map/types";
import { isCoordinateInJapan, viewForUserLocation } from "../components/map/japanMapLimits";
import { useLocation } from "../location/LocationProvider";
import { savedRegionLabel } from "../regions/cities";
import { formatView } from "../components/map/mapDebug";
import { useIssueTypes } from "../domain/IssueTypesProvider";
import { issueTypeDef, issueTypeLabel } from "../domain/issueTypes";
import { JAPAN_NATIONAL } from "../regions/catalog";
import { clampMapRegion, JAPAN_GEO_BOUNDS, mapRegionsEqual, sanitizeMapRegion } from "../components/map/japanMapLimits";
import {
  fitCoordinatesForMunicipality,
  mapViewForHeatCell,
  mapViewForMunicipality,
} from "../regions/boundaries";
import type { SavedRegion } from "../regions/types";
import { useTheme } from "../theme/ThemeProvider";

interface Props {
  deviceId: string | null;
  regions: SavedRegion[];
  adsHidden?: boolean;
}

const REGION_DELTA_MANUAL = 0.55;
const REGION_DELTA_GPS = 0.14;

function scopeViewForRegion(region: SavedRegion): {
  view: MapRegionView;
  fitCoordinates?: { latitude: number; longitude: number }[];
} {
  if (region.cityCode) {
    const boundaryView = mapViewForMunicipality(region.cityCode);
    const fitCoordinates = fitCoordinatesForMunicipality(region.cityCode);
    if (boundaryView) {
      return { view: boundaryView, fitCoordinates };
    }
  }
  const delta = region.source === "gps" ? REGION_DELTA_GPS : REGION_DELTA_MANUAL;
  return {
    view: {
      latitude: region.latitude,
      longitude: region.longitude,
      latitudeDelta: delta,
      longitudeDelta: delta,
    },
  };
}

function reportsInView(all: MapReport[], view: MapRegionView): MapReport[] {
  const [minLng, minLat, maxLng, maxLat] = bboxOfView(view);
  return all.filter(
    (r) =>
      r.latitude >= minLat &&
      r.latitude <= maxLat &&
      r.longitude >= minLng &&
      r.longitude <= maxLng,
  );
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}

type MapTimeRange = "24h" | "7d" | "30d" | "all";
const TIME_RANGES: MapTimeRange[] = ["24h", "7d", "30d", "all"];

function observedSinceForRange(range: MapTimeRange): string | undefined {
  if (range === "all") return undefined;
  const hours = range === "24h" ? 24 : range === "7d" ? 24 * 7 : 24 * 30;
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

function formatObservedTime(iso: string | undefined, locale: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return d.toLocaleString(locale === "ja" ? "ja-JP" : "en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return d.toISOString().slice(0, 16).replace("T", " ");
  }
}

export function DashboardScreen({ deviceId, regions, adsHidden }: Props) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const { defs } = useIssueTypes();
  const { mode, theme } = useTheme();
  const styles = useMemo(() => createStyles(theme, mode), [theme, mode]);
  const [scope, setScope] = useState<string>("national");
  const [layer, setLayer] = useState<LayerValue>("all");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [focusTarget, setFocusTarget] = useState<MapFocusTarget | null>(null);
  const [selectedMarker, setSelectedMarker] = useState<MapMarker | null>(null);
  const focusSeqRef = useRef(0);
  const chromeAnim = useRef(new Animated.Value(1)).current;
  const chromeRestoreTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [scopeReports, setScopeReports] = useState<MapReport[]>([]);
  const [pinReports, setPinReports] = useState<MapReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [timeRange, setTimeRange] = useState<MapTimeRange>("all");
  const observedSince = useMemo(() => observedSinceForRange(timeRange), [timeRange]);
  const [zoomCommand, setZoomCommand] = useState<{ key: number; delta: number } | null>(null);
  const zoomSeq = useRef(0);
  const [locationNote, setLocationNote] = useState<string | null>(null);
  const { permission: locationPermission, coordinate, refresh: refreshLocation } = useLocation();

  const scopeView = useMemo(() => {
    if (scope === "national") return { view: JAPAN_NATIONAL as MapRegionView };
    const region = regions.find((r) => r.id === scope);
    if (!region) return { view: JAPAN_NATIONAL as MapRegionView };
    return scopeViewForRegion(region);
  }, [scope, regions]);

  /** Camera recenters only when scope/region *data* changes — not when the regions array reloads. */
  const scopeCameraKey = useMemo(() => {
    if (scope === "national") return "national";
    const region = regions.find((r) => r.id === scope);
    if (!region) return `pending:${scope}`;
    const code = region.cityCode ?? "";
    return `${scope}:${region.latitude.toFixed(5)}:${region.longitude.toFixed(5)}:${code}:${region.source}`;
  }, [scope, regions]);

  const [mapView, setMapView] = useState<MapRegionView>(scopeView.view);
  const [pinMode, setPinMode] = useState(false);
  const [heatLayer, setHeatLayer] = useState<HeatCellLayer>(() =>
    heatLayerForView(scopeView.view),
  );
  const [heatState, setHeatState] = useState<{
    layer: HeatCellLayer;
    cells: HeatMapCell[];
    key?: string;
    ready?: boolean;
  }>(() => ({ layer: heatLayerForView(scopeView.view), cells: [], ready: false }));

  /** Nationwide cache keyed by issue filter, tier, and time cutoff. */
  const heatCacheRef = useRef<Map<string, HeatMapCell[]>>(new Map());
  /** Last fetched padded bbox for municipality heat & street pins to skip redundant fetches on small pans. */
  const muniCacheRef = useRef<{
    filter: LayerValue;
    since: string;
    bbox: Bbox;
    cells: HeatMapCell[];
  } | null>(null);
  const pinCacheRef = useRef<{ filter: LayerValue; since: string; bbox: Bbox } | null>(null);

  const displayHeatLayer = useMemo(
    () => effectiveHeatLayer(heatLayer, mapView),
    [heatLayer, mapView],
  );

  const heatTierTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastScopeCameraKey = useRef<string | null>(null);
  const loadedScopeKeyRef = useRef<string | null>(null);
  const [pickedCell, setPickedCell] = useState<HeatCellView | null>(null);

  useEffect(() => {
    if (scopeCameraKey.startsWith("pending:")) return;
    if (lastScopeCameraKey.current === scopeCameraKey) return;
    lastScopeCameraKey.current = scopeCameraKey;
    setPinMode(false);
    setSelectedMarker(null);
    setHeatLayer(heatLayerForView(scopeView.view));
    focusSeqRef.current += 1;
    setFocusTarget({
      view: scopeView.view,
      key: focusSeqRef.current,
      fitCoordinates: scopeView.fitCoordinates,
    });
    mapLog("scope changed", { scope, areaSqKm: viewportAreaSqKm(scopeView.view).toFixed(0) });
  }, [scopeCameraKey, scope, scopeView]);

  const flyToView = useCallback((next: MapRegionView) => {
    const clamped = sanitizeMapRegion(clampMapRegion(next));
    focusSeqRef.current += 1;
    setFocusTarget({ view: clamped, key: focusSeqRef.current });
    setSelectedMarker(null);
  }, []);

  const handleSelectCell = useCallback(
    (cell: HeatCellView) => {
      setPickedCell(cell);
      const next = mapViewForHeatCell(cell);
      if (!next) return;
      flyToView(next);
      mapLog("heat cell drill-down", {
        cellId: cell.id,
        fromLayer: cell.layer,
        areaSqKm: viewportAreaSqKm(next).toFixed(0),
      });
    },
    [flyToView],
  );

  const handleSelectCluster = useCallback(
    (expansionView: MapRegionView) => {
      flyToView(expansionView);
    },
    [flyToView],
  );

  const handleRecenter = useCallback(() => {
    flyToView(scopeView.view);
  }, [flyToView, scopeView.view]);

  const handleZoom = useCallback((direction: 1 | -1) => {
    zoomSeq.current += 1;
    setZoomCommand({ key: zoomSeq.current, delta: direction * MAP_ZOOM_BUTTON_DELTA });
  }, []);

  const handleMyLocation = useCallback(async () => {
    setLocationNote(null);
    let fix = { permission: locationPermission, coordinate };
    if (fix.permission !== "granted" || !fix.coordinate) {
      fix = await refreshLocation();
    }
    if (fix.permission === "denied") {
      setLocationNote(t("dashboard.locationDenied"));
      await Linking.openSettings().catch(() => undefined);
      return;
    }
    if (!fix.coordinate) {
      setLocationNote(t("dashboard.locationFailed"));
      return;
    }
    if (!isCoordinateInJapan(fix.coordinate)) {
      setLocationNote(t("dashboard.locationOutsideJapan"));
      return;
    }
    flyToView(viewForUserLocation(fix.coordinate));
  }, [coordinate, flyToView, locationPermission, refreshLocation, t]);

  const heatGestureHandlerRef = useRef<(active: boolean) => void>(() => {});
  const mapPinchingRef = useRef(false);

  const handleGestureStateChange = useCallback(
    (active: boolean) => {
      mapPinchingRef.current = active;
      heatGestureHandlerRef.current(active);
      if (!active) {
        if (heatTierTimer.current) clearTimeout(heatTierTimer.current);
        heatTierTimer.current = null;
        setHeatLayer(nextHeatLayer(heatLayerRef.current, mapViewRef.current));
        setPinMode((prev) => nextPinMode(prev, mapViewRef.current));
      }
      if (chromeRestoreTimer.current) {
        clearTimeout(chromeRestoreTimer.current);
        chromeRestoreTimer.current = null;
      }
      if (active) {
        Animated.timing(chromeAnim, {
          toValue: 0,
          duration: 140,
          useNativeDriver: true,
        }).start();
      } else {
        chromeRestoreTimer.current = setTimeout(() => {
          Animated.timing(chromeAnim, {
            toValue: 1,
            duration: 220,
            useNativeDriver: true,
          }).start();
        }, 260);
      }
    },
    [chromeAnim],
  );

  useEffect(
    () => () => {
      if (chromeRestoreTimer.current) clearTimeout(chromeRestoreTimer.current);
    },
    [],
  );

  const handleMapViewChange = useCallback((next: MapRegionView) => {
    const clamped = sanitizeMapRegion(clampMapRegion(next));
    setMapView((prev) => (mapRegionsEqual(prev, clamped) ? prev : clamped));
    if (mapPinchingRef.current) return;
    if (heatTierTimer.current) clearTimeout(heatTierTimer.current);
    heatTierTimer.current = setTimeout(() => {
      heatTierTimer.current = null;
      setPinMode((prev) => {
        const nextMode = nextPinMode(prev, clamped);
        if (nextMode !== prev) {
          mapLog("pin mode toggle", {
            pinMode: nextMode,
            areaSqKm: viewportAreaSqKm(clamped).toFixed(1),
          });
        }
        return nextMode;
      });
      setHeatLayer((prev) => {
        const nextLayer = nextHeatLayer(prev, clamped);
        if (nextLayer !== prev) {
          mapLog("heat layer toggle", {
            heatLayer: nextLayer,
            areaSqKm: viewportAreaSqKm(clamped).toFixed(0),
          });
        }
        return nextLayer;
      });
    }, 420);
  }, []);

  const loadSeq = useRef(0);
  const loadScope = useCallback(async () => {
    const seq = ++loadSeq.current;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchReports(clientConfig(deviceId ?? "dashboard"), {
        issueType: layer === "all" ? undefined : layer,
        bbox:
          scope === "national"
            ? [
                JAPAN_GEO_BOUNDS.minLng,
                JAPAN_GEO_BOUNDS.minLat,
                JAPAN_GEO_BOUNDS.maxLng,
                JAPAN_GEO_BOUNDS.maxLat,
              ]
            : bboxOfView(scopeView.view),
        limit: 2000,
        observedSince,
      });
      if (seq !== loadSeq.current) return;
      loadedScopeKeyRef.current = `${layer}:${observedSince ?? "all"}`;
      setScopeReports(data);
      mapLog("scope reports loaded", { count: data.length, scope, layer, timeRange });
    } catch (err) {
      if (seq !== loadSeq.current) return;
      reportError(err, { area: "dashboard", action: "fetchReports", extra: { scope, layer } });
      setError(t("dashboard.loadFailed"));
      setScopeReports([]);
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [deviceId, layer, observedSince, scopeView, scope, t, timeRange]);

  useEffect(() => {
    void loadScope();
  }, [loadScope]);

  // Clear padded viewport caches & pin selection when issue-type filter changes.
  useEffect(() => {
    muniCacheRef.current = null;
    pinCacheRef.current = null;
    setSelectedMarker(null);
  }, [layer]);

  useEffect(() => {
    heatCacheRef.current.clear();
    muniCacheRef.current = null;
    pinCacheRef.current = null;
  }, [timeRange]);

  useEffect(() => {
    if (pinMode) return;

    const issueType = layer === "all" ? undefined : layer;
    const isNationwideTier = displayHeatLayer === "macro" || displayHeatLayer === "prefecture";
    const sinceKey = observedSince ?? "all";
    const cacheKey = heatQueryKey(layer, displayHeatLayer, observedSince);

    if (isNationwideTier) {
      const cached = heatCacheRef.current.get(cacheKey);
      if (cached) {
        setHeatState((prev) =>
          prev.key === cacheKey && prev.cells === cached
            ? prev
            : { layer: displayHeatLayer, cells: cached, key: cacheKey, ready: true },
        );
        return;
      }
    } else {
      const currentBbox = bboxOfView(mapView);
      const muniCached = muniCacheRef.current;
      if (
        muniCached &&
        muniCached.filter === layer &&
        muniCached.since === sinceKey &&
        bboxContains(muniCached.bbox, currentBbox)
      ) {
        setHeatState((prev) =>
          prev.key === cacheKey && prev.cells === muniCached.cells
            ? prev
            : { layer: "municipality", cells: muniCached.cells, key: cacheKey, ready: true },
        );
        return;
      }
    }

    const controller = new AbortController();
    let cancelled = false;
    const debounceMs = isNationwideTier ? 0 : 180;
    const fetchBbox = isNationwideTier ? undefined : paddedBboxOfView(mapView, 1.5);
    const filteredReports =
      layer === "all"
        ? scopeReports
        : scopeReports.filter((r) => r.issueType === layer);

    const timer = setTimeout(() => {
      void (async () => {
        try {
          const cells = await fetchHeatMap(
            clientConfig(deviceId ?? "dashboard"),
            {
              layer: displayHeatLayer,
              issueType,
              bbox: fetchBbox,
              since: observedSince,
            },
            fetch,
            controller.signal,
          );
          if (cancelled) return;
          if (isNationwideTier) {
            heatCacheRef.current.set(cacheKey, cells);
          } else if (fetchBbox) {
            muniCacheRef.current = { filter: layer, since: sinceKey, bbox: fetchBbox, cells };
          }
          setHeatState({ layer: displayHeatLayer, cells, key: cacheKey, ready: true });
          mapLog("heat map loaded", {
            layer: displayHeatLayer,
            cells: cells.length,
            filter: layer,
          });

          // Warm prefecture cache quietly when starting on macro for instant zoom-in.
          const prefKey = heatQueryKey(layer, "prefecture", observedSince);
          if (displayHeatLayer === "macro" && !heatCacheRef.current.has(prefKey)) {
            void fetchHeatMap(
              clientConfig(deviceId ?? "dashboard"),
              { layer: "prefecture", issueType, since: observedSince },
              fetch,
              controller.signal,
            )
              .then((prefCells) => {
                if (!cancelled) heatCacheRef.current.set(prefKey, prefCells);
              })
              .catch(() => {});
          }
        } catch (err) {
          if (cancelled || isAbortError(err)) return;
          const status = err instanceof Error && /\(404\)/.test(err.message) ? 404 : 0;
          if (status === 404) {
            const fallback = heatAggregatesFromReports(
              filteredReports,
              mapView,
              displayHeatLayer,
            );
            setHeatState({ layer: displayHeatLayer, cells: fallback, key: cacheKey, ready: true });
            mapLog("heat map fallback (client)", {
              layer: displayHeatLayer,
              cells: fallback.length,
            });
            return;
          }
          reportError(err, {
            area: "dashboard",
            action: "fetchHeatMap",
            extra: { scope, layer },
          });
        }
      })();
    }, debounceMs);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [deviceId, displayHeatLayer, layer, mapView, observedSince, pinMode, scope, scopeReports]);

  useEffect(() => {
    if (!pinMode) {
      setPinReports([]);
      setSelectedMarker(null);
      pinCacheRef.current = null;
      return;
    }

    const currentBbox = bboxOfView(mapView);
    const cached = pinCacheRef.current;
    const sinceKey = observedSince ?? "all";
    if (
      cached &&
      cached.filter === layer &&
      cached.since === sinceKey &&
      bboxContains(cached.bbox, currentBbox)
    ) {
      return;
    }

    const controller = new AbortController();
    let cancelled = false;
    const fetchBbox = paddedBboxOfView(mapView, 1.6);

    const timer = setTimeout(() => {
      void (async () => {
        try {
          const data = await fetchReports(
            clientConfig(deviceId ?? "dashboard"),
            {
              issueType: layer === "all" ? undefined : layer,
              bbox: fetchBbox,
              limit: 500,
              observedSince,
            },
            fetch,
            controller.signal,
          );
          if (cancelled) return;
          pinCacheRef.current = { filter: layer, since: sinceKey, bbox: fetchBbox };
          setPinReports(data);
          mapLog("pin reports loaded", { count: data.length });
        } catch (err) {
          if (cancelled || isAbortError(err)) return;
          reportError(err, {
            area: "dashboard",
            action: "fetchPinReports",
            extra: { scope, layer },
          });
          setPinReports([]);
        }
      })();
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [deviceId, layer, mapView, observedSince, pinMode, scope]);

  const showPins = pinMode;
  const visibleReports = useMemo(
    () => (showPins ? reportsInView(pinReports, mapView) : []),
    [showPins, pinReports, mapView],
  );

  const markers = useMemo<MapMarker[]>(
    () =>
      visibleReports.map((r) => {
        const def = issueTypeDef(r.issueType, defs);
        return {
          id: r.id,
          issueType: r.issueType,
          latitude: r.latitude,
          longitude: r.longitude,
          color: def.color,
          icon: def.icon,
          note: r.note,
          observedAt: r.observedAt ?? r.createdAt,
        };
      }),
    [visibleReports, defs],
  );

  const heatCellsImmediate = useMemo((): HeatCellView[] => {
    if (showPins) return [];
    const filteredReports =
      layer === "all"
        ? scopeReports
        : scopeReports.filter((r) => r.issueType === layer);
    const scopeStamp = `${layer}:${observedSince ?? "all"}`;
    const reportsForHeat =
      loadedScopeKeyRef.current === scopeStamp ? filteredReports : [];
    const cacheKey = heatQueryKey(layer, displayHeatLayer, observedSince);
    const aggregates = resolveHeatAggregatesForLayer(displayHeatLayer, heatState, {
      cacheKey,
      cache: heatCacheRef.current,
      reports: reportsForHeat,
      view: mapView,
    });
    return heatCellsFromAggregates(aggregates, mapView, displayHeatLayer);
  }, [heatState, mapView, observedSince, showPins, displayHeatLayer, layer, scopeReports]);

  const heatOverlay = useHeatOverlayTransition(displayHeatLayer, heatCellsImmediate);
  heatGestureHandlerRef.current = heatOverlay.onMapGestureChange;
  const mapViewRef = useRef(mapView);
  mapViewRef.current = mapView;
  const heatLayerRef = useRef(heatLayer);
  heatLayerRef.current = heatLayer;

  /** Deferred camera only — heat has its own pinch freeze / tier mute. */
  const mapOverlayView = useDeferredValue(mapView);
  const mapShowPins = useDeferredValue(showPins);

  const showHeatLabels = false;
  const legendRanges = ["0", "1–10", "11–100", "101–1k", "1k–10k", "10k+"];
  const legendIndexes = useMemo(() => {
    const present = new Set<number>();
    const source = heatOverlay.overlayCells.length
      ? heatOverlay.overlayCells
      : heatState.cells;
    for (const cell of source) {
      const count = cell.count;
      const index =
        count <= 0 ? 0 : count <= 10 ? 1 : count <= 100 ? 2 : count <= 1000 ? 3 : count <= 10000 ? 4 : 5;
      present.add(index);
    }
    if (present.size === 0) present.add(0);
    return [...present].sort((a, b) => a - b);
  }, [heatOverlay.overlayCells, heatState.cells]);
  const okinawaCell = heatOverlay.overlayCells.find(
    (cell) => cell.layer === "macro" && cell.id === "okinawa",
  );
  const heatMode = showPins ? "pins" : heatOverlay.overlayLayer;

  useEffect(() => {
    const area = viewportAreaSqKm(mapView);
    const lit = heatOverlay.overlayCells.filter((c) => c.count > 0);
    mapLog("dashboard map state", {
      showPins,
      heatMode,
      showHeatLabels,
      areaSqKm: area.toFixed(1),
      pinModeAtOrBelowKm: PIN_MODE_ON_MAX_SQ_KM,
      zoomInHint:
        !showPins && area > PIN_MODE_ON_MAX_SQ_KM
          ? `pinch zoom until area ≤ ${PIN_MODE_ON_MAX_SQ_KM} km² for pins`
          : null,
      reportsInScope: scopeReports.length,
      reportsInView: visibleReports.length,
      markers: markers.length,
      heatCells: heatOverlay.overlayCells.length,
      litCells: lit.length,
      ...formatView(mapView),
    });
  }, [
    showPins,
    heatMode,
    showHeatLabels,
    mapView,
    scopeReports.length,
    visibleReports.length,
    markers.length,
    heatOverlay.overlayCells,
  ]);

  const reportCountLabel = loading
    ? t("dashboard.loading")
    : t("dashboard.reportCount", { count: scopeReports.length });

  const activeLayerDef = layer === "all" ? null : issueTypeDef(layer, defs);
  const layerLabel =
    layer === "all" ? t("dashboard.allTypes") : issueTypeLabel(activeLayerDef!, locale);

  const showRecenter = useMemo(
    () => hasPannedFromScope(mapView, scopeView.view),
    [mapView, scopeView.view],
  );

  const chromeOpacity = chromeAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.24, 1],
  });
  const topChromeTranslateY = chromeAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-5, 0],
  });

  const litHeatCells = heatOverlay.overlayCells.filter((c) => c.count > 0).length;
  const showMarkerSheet = Boolean(selectedMarker);
  const showFloatingBottomCard = Boolean(
    !showMarkerSheet &&
      (error ||
        locationNote ||
        (!loading && scopeReports.length === 0 && litHeatCells === 0 && !showPins)),
  );
  const userLocation =
    coordinate && isCoordinateInJapan(coordinate) ? coordinate : null;

  return (
    <View style={styles.root}>
      <View style={styles.mapWrap}>
        <ReportMap
          view={mapOverlayView}
          lodView={mapView}
          recenterView={scopeView.view}
          fitCoordinates={scopeView.fitCoordinates}
          focusTarget={focusTarget}
          markers={markers}
          heatCells={heatOverlay.overlayCells}
          heatTier={heatOverlay.overlayLayer}
          heatCrossfade={heatOverlay.crossfade}
          showPins={mapShowPins}
          showHeatLabels={showHeatLabels}
          selectedMarkerId={selectedMarker?.id ?? null}
          onSelectMarker={(marker) => {
            setSelectedMarker(marker);
            if (!marker) setPickedCell(null);
          }}
          onSelectCell={handleSelectCell}
          onSelectCluster={handleSelectCluster}
          onGestureStateChange={handleGestureStateChange}
          scopeKey={scope}
          onViewChange={handleMapViewChange}
          zoomCommand={zoomCommand}
          userLocation={userLocation}
          locale={locale}
        />

        <Animated.View
          pointerEvents="box-none"
          style={[
            styles.floatingTop,
            {
              opacity: chromeOpacity,
              transform: [{ translateY: topChromeTranslateY }],
            },
          ]}
        >
          <View style={styles.topRow} pointerEvents="box-none">
            <TouchableOpacity
              style={styles.filterPill}
              accessibilityLabel={t("dashboard.selectLayer")}
              onPress={() => setSheetOpen(true)}
            >
              <View
                style={[
                  styles.filterDot,
                  { backgroundColor: activeLayerDef?.color ?? theme.colors.primary },
                ]}
              >
                <Ionicons
                  name={(activeLayerDef?.icon ?? "layers") as never}
                  size={13}
                  color="#fff"
                />
              </View>
              <Text style={styles.filterText} numberOfLines={1}>
                {layerLabel}
              </Text>
              <Text style={styles.filterCount}>{reportCountLabel}</Text>
              <Ionicons name="chevron-down" size={14} color={theme.colors.textMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.scopeRow}
            contentContainerStyle={styles.scopeRowContent}
          >
            <ScopeTab
              label={t("dashboard.national")}
              active={scope === "national"}
              onPress={() => setScope("national")}
              styles={styles}
            />
            {regions.map((r) => (
              <ScopeTab
                key={r.id}
                label={savedRegionLabel(r, locale)}
                active={scope === r.id}
                onPress={() => setScope(r.id)}
                styles={styles}
              />
            ))}
          </ScrollView>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.scopeRow}
            contentContainerStyle={styles.scopeRowContent}
          >
            {TIME_RANGES.map((range) => (
              <ScopeTab
                key={range}
                label={t(`dashboard.range.${range}`)}
                active={timeRange === range}
                onPress={() => setTimeRange(range)}
                styles={styles}
              />
            ))}
          </ScrollView>
        </Animated.View>

        <Animated.View
          pointerEvents="box-none"
          style={[
            styles.fabStack,
            (showFloatingBottomCard || showMarkerSheet || pickedCell) && styles.fabStackRaised,
            showMarkerSheet && styles.fabStackSheet,
            { opacity: chromeOpacity },
          ]}
        >
          <TouchableOpacity
            style={styles.recenterBtn}
            accessibilityLabel={t("dashboard.zoomIn")}
            onPress={() => handleZoom(1)}
          >
            <Ionicons name="add" size={22} color={theme.colors.text} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.recenterBtn}
            accessibilityLabel={t("dashboard.zoomOut")}
            onPress={() => handleZoom(-1)}
          >
            <Ionicons name="remove" size={22} color={theme.colors.text} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.recenterBtn}
            accessibilityLabel={t("dashboard.myLocation")}
            onPress={() => void handleMyLocation()}
          >
            <Ionicons name="navigate" size={20} color={theme.colors.text} />
          </TouchableOpacity>
          {showRecenter ? (
            <TouchableOpacity
              style={styles.recenterBtn}
              accessibilityLabel={t("dashboard.recenter")}
              onPress={handleRecenter}
            >
              <Ionicons name="scan" size={20} color={theme.colors.text} />
            </TouchableOpacity>
          ) : null}
        </Animated.View>

        {showMarkerSheet && selectedMarker ? (
          <ReportDetailSheet
            title={issueTypeLabel(issueTypeDef(selectedMarker.issueType, defs), locale)}
            when={formatObservedTime(selectedMarker.observedAt, locale)}
            note={selectedMarker.note}
            coordinateLabel={t("dashboard.coordinates", {
              lat: selectedMarker.latitude.toFixed(5),
              lng: selectedMarker.longitude.toFixed(5),
            })}
            color={selectedMarker.color}
            icon={selectedMarker.icon}
            closeLabel={t("common.close")}
            onClose={() => setSelectedMarker(null)}
          />
        ) : null}

        {displayHeatLayer === "macro" && okinawaCell && !showPins ? (
          <View
            pointerEvents="none"
            style={[
              styles.okinawaInset,
              (showFloatingBottomCard || showMarkerSheet || pickedCell) && styles.okinawaRaised,
            ]}
          >
            <View style={[styles.legendSwatch, { backgroundColor: okinawaCell.color }]} />
            <Text style={styles.legendText}>{areaName("macro", "okinawa", locale)}</Text>
          </View>
        ) : null}

        {!showPins ? (
        <View
          pointerEvents="none"
          style={[
            styles.legend,
            (showFloatingBottomCard || showMarkerSheet || pickedCell) && styles.legendRaised,
          ]}
        >
          {legendIndexes.map((index) => {
            const bucket = DENSITY_BUCKETS[index];
            if (!bucket) return null;
            return (
              <View key={bucket.label} style={styles.legendItem}>
                <View style={[styles.legendSwatch, { backgroundColor: bucket.color }]} />
                <Text style={styles.legendText}>{legendRanges[index]}</Text>
              </View>
            );
          })}
        </View>
        ) : null}

        {pickedCell && !showMarkerSheet ? (
          <View style={styles.floatingCard}>
            <View style={styles.markerPreview}>
              <View style={[styles.markerBadge, { backgroundColor: pickedCell.color }]} />
              <View style={styles.markerMeta}>
                <Text style={styles.markerTitle}>
                  {areaName(pickedCell.layer, pickedCell.id, locale)}
                </Text>
                <Text style={styles.markerSub}>
                  {t("dashboard.reportCount", { count: pickedCell.count })}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setPickedCell(null)}
                accessibilityLabel={t("common.close")}
              >
                <Ionicons name="close" size={20} color={theme.colors.textMuted} />
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {showFloatingBottomCard && !pickedCell ? (
          <View style={styles.floatingCard}>
            {error ? (
              <Text style={styles.infoError}>{error}</Text>
            ) : locationNote ? (
              <Text style={styles.infoEmpty}>{locationNote}</Text>
            ) : (
              <Text style={styles.infoEmpty}>{t("dashboard.noReports")}</Text>
            )}
          </View>
        ) : null}
      </View>

      <AdBanner hidden={adsHidden} />

      <LayerSelector
        visible={sheetOpen}
        current={layer}
        onSelect={setLayer}
        onClose={() => setSheetOpen(false)}
      />
    </View>
  );
}

function ScopeTab({
  label,
  active,
  onPress,
  styles,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <TouchableOpacity
      style={[styles.scopeTab, active && styles.scopeTabActive]}
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
    >
      <Text style={[styles.scopeTabText, active && styles.scopeTabTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

function createStyles(
  theme: { colors: Record<string, string>; spacing: (n: number) => number },
  mode: "dark" | "light",
) {
  const glassBg = mode === "dark" ? "rgba(15, 23, 42, 0.86)" : "rgba(255, 255, 255, 0.92)";
  const glassBorder = mode === "dark" ? "rgba(148, 163, 184, 0.22)" : "rgba(15, 23, 42, 0.12)";
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: theme.colors.bg,
      ...(Platform.OS === "web" ? { minHeight: 0 } : null),
    },
    mapWrap: {
      flex: 1,
      overflow: "hidden",
      minHeight: 200,
      ...(Platform.OS === "web"
        ? { position: "relative", alignSelf: "stretch", width: "100%", minHeight: 0 }
        : null),
    },
    floatingTop: {
      position: "absolute",
      top: 12,
      left: 0,
      right: 0,
      zIndex: 1100,
    },
    topRow: {
      paddingHorizontal: 14,
      flexDirection: "row",
      alignItems: "center",
    },
    filterPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      backgroundColor: glassBg,
      borderColor: glassBorder,
      borderWidth: 1,
      borderRadius: 999,
      paddingVertical: 7,
      paddingLeft: 8,
      paddingRight: 12,
      maxWidth: "100%",
      shadowColor: "#000",
      shadowOpacity: 0.22,
      shadowRadius: 8,
      elevation: 4,
    },
    filterDot: {
      width: 24,
      height: 24,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
    },
    filterText: {
      color: theme.colors.text,
      fontSize: 14,
      fontWeight: "800",
      flexShrink: 1,
    },
    filterCount: {
      color: theme.colors.primary,
      fontSize: 12,
      fontWeight: "800",
    },
    scopeRow: { marginTop: 8 },
    scopeRowContent: { paddingHorizontal: 14 },
    scopeTab: {
      paddingVertical: 6,
      paddingHorizontal: 13,
      borderRadius: 999,
      backgroundColor: glassBg,
      marginRight: 8,
      borderWidth: 1,
      borderColor: glassBorder,
      shadowColor: "#000",
      shadowOpacity: 0.16,
      shadowRadius: 4,
      elevation: 2,
    },
    scopeTabActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
    scopeTabText: { color: theme.colors.text, fontSize: 12, fontWeight: "700" },
    scopeTabTextActive: { color: "#fff" },
    breadcrumbRow: {
      marginTop: 8,
      paddingHorizontal: 14,
      alignItems: "flex-start",
    },
    breadcrumbPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      backgroundColor: glassBg,
      borderColor: glassBorder,
      borderWidth: 1,
      borderRadius: 999,
      paddingVertical: 4,
      paddingHorizontal: 10,
    },
    breadcrumbText: {
      color: theme.colors.text,
      fontSize: 11,
      fontWeight: "700",
    },
    breadcrumbSep: {
      color: theme.colors.textMuted,
      fontSize: 11,
    },
    breadcrumbTier: {
      color: theme.colors.primary,
      fontSize: 11,
      fontWeight: "800",
    },
    fabStack: {
      position: "absolute",
      right: 14,
      bottom: 16,
      gap: 10,
      alignItems: "center",
      zIndex: 1200,
    },
    fabStackRaised: {
      bottom: 92,
    },
    fabStackSheet: {
      bottom: 210,
    },
    recenterBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: glassBg,
      borderColor: glassBorder,
      borderWidth: 1,
      alignItems: "center",
      justifyContent: "center",
      shadowColor: "#000",
      shadowOpacity: 0.25,
      shadowRadius: 6,
      elevation: 4,
    },
    layersBtn: {
      width: 50,
      height: 50,
      borderRadius: 25,
      backgroundColor: theme.colors.primary,
      alignItems: "center",
      justifyContent: "center",
      shadowColor: "#000",
      shadowOpacity: 0.3,
      shadowRadius: 6,
      elevation: 4,
    },
    okinawaInset: {
      position: "absolute",
      left: 10,
      bottom: 40,
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      backgroundColor: glassBg,
      borderRadius: 999,
      paddingVertical: 3,
      paddingHorizontal: 8,
      borderWidth: 1,
      borderColor: glassBorder,
      zIndex: 1100,
    },
    okinawaRaised: { bottom: 122 },
    legend: {
      position: "absolute",
      left: 10,
      bottom: 8,
      flexDirection: "row",
      flexWrap: "nowrap",
      gap: 6,
      zIndex: 1100,
      maxWidth: "72%",
    },
    legendRaised: { bottom: 92 },
    legendItem: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      backgroundColor: glassBg,
      borderRadius: 999,
      paddingVertical: 3,
      paddingHorizontal: 6,
      borderWidth: 1,
      borderColor: glassBorder,
    },
    legendSwatch: { width: 10, height: 10, borderRadius: 2 },
    legendText: { color: theme.colors.text, fontSize: 10, fontWeight: "700" },
    floatingCard: {
      position: "absolute",
      left: 14,
      right: 14,
      bottom: 16,
      backgroundColor: glassBg,
      borderColor: glassBorder,
      borderWidth: 1,
      borderRadius: 16,
      padding: 14,
      zIndex: 1150,
      shadowColor: "#000",
      shadowOpacity: 0.28,
      shadowRadius: 10,
      elevation: 6,
    },
    infoEmpty: { color: theme.colors.textMuted, fontStyle: "italic", fontSize: 13 },
    infoError: { color: theme.colors.danger, fontSize: 13, fontWeight: "600" },
    markerPreview: { flexDirection: "row", alignItems: "center", gap: 12 },
    markerBadge: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: "center",
      justifyContent: "center",
    },
    markerMeta: { flex: 1 },
    markerTitle: { color: theme.colors.text, fontSize: 15, fontWeight: "800" },
    markerSub: { color: theme.colors.textMuted, fontSize: 12, marginTop: 2 },
  });
}
