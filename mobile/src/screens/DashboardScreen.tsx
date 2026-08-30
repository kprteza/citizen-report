import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import ReportMap from "../components/map/ReportMap";
import { mapLog } from "../components/map/mapDebug";
import type { MapMarker, MapRegionView } from "../components/map/types";
import { LayerSelector, type LayerValue } from "../components/LayerSelector";
import { AdBanner } from "../components/AdBanner";
import { useLocale } from "../i18n/LocaleProvider";
import { fetchHeatMap, fetchReports, type MapReport } from "../api/reportClient";
import { clientConfig } from "../config";
import { reportError } from "../errors/reportError";
import {
  effectiveHeatLayer,
  heatAggregatesFromReports,
  heatCellsFromAggregates,
  heatLayerForView,
  nextHeatLayer,
  nextPinMode,
  type HeatCellLayer,
  PIN_MODE_ON_MAX_SQ_KM,
  viewportAreaSqKm,
} from "../domain/mapDensity";
import { savedRegionLabel } from "../regions/cities";
import { formatView } from "../components/map/mapDebug";
import { issueTypeDef } from "../domain/issueTypes";
import { JAPAN_NATIONAL } from "../regions/catalog";
import { clampMapRegion, sanitizeMapRegion } from "../components/map/japanMapLimits";
import {
  fitCoordinatesForMunicipality,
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

function bboxOf(view: MapRegionView): [number, number, number, number] {
  return [
    view.longitude - view.longitudeDelta / 2,
    view.latitude - view.latitudeDelta / 2,
    view.longitude + view.longitudeDelta / 2,
    view.latitude + view.latitudeDelta / 2,
  ];
}

function reportsInView(all: MapReport[], view: MapRegionView): MapReport[] {
  const [minLng, minLat, maxLng, maxLat] = bboxOf(view);
  return all.filter(
    (r) =>
      r.latitude >= minLat &&
      r.latitude <= maxLat &&
      r.longitude >= minLng &&
      r.longitude <= maxLng,
  );
}

export function DashboardScreen({ deviceId, regions, adsHidden }: Props) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [scope, setScope] = useState<string>("national");
  const [layer, setLayer] = useState<LayerValue>("all");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [scopeReports, setScopeReports] = useState<MapReport[]>([]);
  const [pinReports, setPinReports] = useState<MapReport[]>([]);
  const [heatAgg, setHeatAgg] = useState<{ regionId: string; count: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const scopeView = useMemo(() => {
    if (scope === "national") return { view: JAPAN_NATIONAL as MapRegionView };
    const region = regions.find((r) => r.id === scope);
    if (!region) return { view: JAPAN_NATIONAL as MapRegionView };
    return scopeViewForRegion(region);
  }, [scope, regions]);

  const [mapView, setMapView] = useState<MapRegionView>(scopeView.view);
  const [pinMode, setPinMode] = useState(false);
  const [heatLayer, setHeatLayer] = useState<HeatCellLayer>(() =>
    heatLayerForView(scopeView.view),
  );
  const prevHeatLayerRef = useRef(heatLayer);

  const displayHeatLayer = useMemo(
    () => effectiveHeatLayer(heatLayer, mapView),
    [heatLayer, mapView],
  );

  useEffect(() => {
    if (prevHeatLayerRef.current !== displayHeatLayer) {
      setHeatAgg([]);
      prevHeatLayerRef.current = displayHeatLayer;
    }
  }, [displayHeatLayer]);

  useEffect(() => {
    setMapView(scopeView.view);
    setPinMode(false);
    setHeatLayer(heatLayerForView(scopeView.view));
    mapLog("scope changed", { scope, areaSqKm: viewportAreaSqKm(scopeView.view).toFixed(0) });
  }, [scopeView, scope]);

  const handleMapViewChange = useCallback((next: MapRegionView) => {
    const clamped = sanitizeMapRegion(clampMapRegion(next));
    setMapView(clamped);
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
  }, []);

  useEffect(() => {
    if (displayHeatLayer !== heatLayer) {
      setHeatLayer(displayHeatLayer);
    }
  }, [displayHeatLayer, heatLayer]);

  const loadScope = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchReports(clientConfig(deviceId ?? "dashboard"), {
        issueType: layer === "all" ? undefined : layer,
        bbox: bboxOf(scopeView.view),
        limit: 2000,
      });
      setScopeReports(data);
      mapLog("scope reports loaded", { count: data.length, scope, layer });
    } catch (err) {
      reportError(err, { area: "dashboard", action: "fetchReports", extra: { scope, layer } });
      setError(t("dashboard.loadFailed"));
      setScopeReports([]);
    } finally {
      setLoading(false);
    }
  }, [deviceId, layer, scopeView, scope, t]);

  const loadPins = useCallback(async () => {
    if (!pinMode) {
      setPinReports([]);
      return;
    }
    try {
      const data = await fetchReports(clientConfig(deviceId ?? "dashboard"), {
        issueType: layer === "all" ? undefined : layer,
        bbox: bboxOf(mapView),
        limit: 500,
      });
      setPinReports(data);
      mapLog("pin reports loaded", { count: data.length });
    } catch (err) {
      reportError(err, { area: "dashboard", action: "fetchPinReports", extra: { scope, layer } });
      setPinReports([]);
    }
  }, [deviceId, layer, mapView, pinMode, scope]);

  useEffect(() => {
    void loadScope();
  }, [loadScope]);

  useEffect(() => {
    if (pinMode) {
      setHeatAgg([]);
      return;
    }
    let cancelled = false;
    const debounceMs = displayHeatLayer === "municipality" ? 200 : 0;
    const filteredReports =
      layer === "all"
        ? scopeReports
        : scopeReports.filter((r) => r.issueType === layer);
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const cells = await fetchHeatMap(clientConfig(deviceId ?? "dashboard"), {
            layer: displayHeatLayer,
            issueType: layer === "all" ? undefined : layer,
            bbox: bboxOf(mapView),
          });
          if (cancelled) return;
          setHeatAgg(cells);
          mapLog("heat map loaded", {
            layer: displayHeatLayer,
            cells: cells.length,
            filter: layer,
          });
        } catch (err) {
          if (cancelled) return;
          const status = err instanceof Error && /\(404\)/.test(err.message) ? 404 : 0;
          if (status === 404) {
            const fallback = heatAggregatesFromReports(
              filteredReports,
              mapView,
              displayHeatLayer,
            );
            setHeatAgg(fallback);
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
          setHeatAgg([]);
        }
      })();
    }, debounceMs);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [deviceId, displayHeatLayer, layer, mapView, pinMode, scope, scopeReports]);

  useEffect(() => {
    void loadPins();
  }, [loadPins]);

  const showPins = pinMode;
  const visibleReports = useMemo(
    () => (showPins ? reportsInView(pinReports, mapView) : []),
    [showPins, pinReports, mapView],
  );

  const markers = useMemo<MapMarker[]>(
    () =>
      visibleReports.map((r) => ({
        id: r.id,
        issueType: r.issueType,
        latitude: r.latitude,
        longitude: r.longitude,
        color: issueTypeDef(r.issueType).color,
      })),
    [visibleReports],
  );

  const heatCells = useMemo(
    () => (showPins ? [] : heatCellsFromAggregates(heatAgg, mapView, displayHeatLayer)),
    [heatAgg, displayHeatLayer, mapView, showPins],
  );

  const showHeatLabels = true;
  const heatMode = showPins ? "pins" : displayHeatLayer;

  useEffect(() => {
    const area = viewportAreaSqKm(mapView);
    const lit = heatCells.filter((c) => c.count > 0);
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
      heatCells: heatCells.length,
      litCells: lit.length,
      ...formatView(mapView),
    });
  }, [showPins, heatMode, showHeatLabels, mapView, scopeReports.length, visibleReports.length, markers.length, heatCells]);

  const reportCountLabel = loading
    ? t("dashboard.loading")
    : t("dashboard.reportCount", { count: scopeReports.length });

  const layerLabel =
    layer === "all" ? t("dashboard.allTypes") : t(`issueTypes.${layer}`);
  const scopeLabel =
    scope === "national"
      ? t("dashboard.national")
      : savedRegionLabel(
          regions.find((r) => r.id === scope) ?? {
            name: t("dashboard.national"),
            latitude: JAPAN_NATIONAL.latitude,
            longitude: JAPAN_NATIONAL.longitude,
          },
          locale,
        );

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.title}>{layerLabel}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scopeRow}>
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
      </View>

      <Text style={styles.modeHint}>
        {showPins ? t("dashboard.pinMode") : t("dashboard.heatMode")}
      </Text>

      <View style={styles.mapWrap}>
        <ReportMap
          view={mapView}
          recenterView={scopeView.view}
          fitCoordinates={scopeView.fitCoordinates}
          markers={markers}
          heatCells={heatCells}
          showPins={showPins}
          showHeatLabels={showHeatLabels}
          scopeKey={scope}
          onViewChange={handleMapViewChange}
        />
        <TouchableOpacity
          style={styles.layersBtn}
          accessibilityLabel={t("dashboard.selectLayer")}
          onPress={() => setSheetOpen(true)}
        >
          <Ionicons name="layers" size={22} color="#fff" />
        </TouchableOpacity>
      </View>

      <View style={styles.infoCard}>
        <View style={styles.infoTop}>
          <Text style={styles.infoScope}>{scopeLabel}</Text>
          <Text style={styles.infoCount}>{reportCountLabel}</Text>
        </View>
        {error ? (
          <Text style={styles.infoError}>{error}</Text>
        ) : !loading && scopeReports.length === 0 ? (
          <Text style={styles.infoEmpty}>{t("dashboard.noReports")}</Text>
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

function createStyles(theme: { colors: Record<string, string>; spacing: (n: number) => number }) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: theme.colors.bg },
    header: { paddingHorizontal: theme.spacing(2), paddingTop: theme.spacing(1.5) },
    title: { color: theme.colors.text, fontSize: 22, fontWeight: "800" },
    scopeRow: { marginTop: theme.spacing(1) },
    scopeTab: {
      paddingVertical: 6,
      paddingHorizontal: 14,
      borderRadius: 999,
      backgroundColor: theme.colors.surface,
      marginRight: 8,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    scopeTabActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
    scopeTabText: { color: theme.colors.textMuted, fontWeight: "700" },
    scopeTabTextActive: { color: "#fff" },
    modeHint: {
      color: theme.colors.textMuted,
      fontSize: 11,
      paddingHorizontal: theme.spacing(2),
      marginTop: 4,
    },
    mapWrap: { flex: 1, marginTop: theme.spacing(0.5), overflow: "hidden", minHeight: 200 },
    layersBtn: {
      position: "absolute",
      right: 16,
      bottom: 16,
      width: 52,
      height: 52,
      borderRadius: 26,
      backgroundColor: theme.colors.primary,
      alignItems: "center",
      justifyContent: "center",
      shadowColor: "#000",
      shadowOpacity: 0.3,
      shadowRadius: 6,
      elevation: 4,
      zIndex: 1200,
    },
    infoCard: {
      backgroundColor: theme.colors.surface,
      borderTopColor: theme.colors.border,
      borderTopWidth: 1,
      padding: theme.spacing(2),
    },
    infoTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    infoScope: { color: theme.colors.text, fontSize: 16, fontWeight: "800" },
    infoCount: { color: theme.colors.primary, fontSize: 15, fontWeight: "800" },
    infoEmpty: { color: theme.colors.textMuted, fontStyle: "italic", marginTop: theme.spacing(1) },
    infoError: { color: theme.colors.danger, marginTop: theme.spacing(1) },
  });
}
