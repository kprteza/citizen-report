import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";
import { reportError } from "../../errors/reportError";
import { clusterMarkers } from "../../domain/mapClustering";
import HeatMapOverlay from "./HeatMapOverlay";
import JapanOutsideMask from "./JapanOutsideMask";
import NeighborLandOccluder from "./NeighborLandOccluder";
import PrefectureBorderLinesOverlay from "./PrefectureBorderLinesOverlay";
import PrefectureBordersOverlay from "./PrefectureBordersOverlay";
import {
  geometryLodForHeatLayer,
  prefectureBorderDisplay,
  resolveHeatDisplayLayer,
} from "./mapBorderRender";
import { GREY_BASE_MAP_STYLE } from "./minimalMapStyle";
import {
  clampMapRegion,
  isValidMapRegion,
  japanNativeMinZoomLevel,
  JAPAN_NATIONAL_VIEW,
  mapRegionNeedsSnap,
  mapRegionsEqual,
  regionExceedsJapanZoomLimit,
  sanitizeMapRegion,
} from "./japanMapLimits";
import { formatView, mapLog } from "./mapDebug";
import type { MapRegionView, ReportMapProps } from "./types";

/** MapView with administrative-region heat polygons and custom color-coded pins. */
export default function ReportMap({
  view,
  lodView,
  recenterView,
  fitCoordinates,
  focusTarget,
  markers,
  heatCells = [],
  heatTier,
  heatCrossfade = null,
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
  const mapRef = useRef<MapView>(null);
  const lastReported = useRef<MapRegionView>(view);
  const pendingRecenter = useRef<MapRegionView | null>(null);
  const programmaticMove = useRef(false);
  /** Android pinch-zoom often skips {@link MapView.onRegionChangeStart}. */
  const gesturingRef = useRef(false);
  const lastStreamAt = useRef(0);
  const revealTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastFocusKey = useRef<number | null>(null);
  const [mapRevealed, setMapRevealed] = useState(false);
  const litCells = heatCells.filter((c) => c.count > 0).length;
  const safeView = sanitizeMapRegion(view);
  const targetView = sanitizeMapRegion(recenterView ?? view);
  const targetRef = useRef(targetView);
  const fitRef = useRef(fitCoordinates);
  targetRef.current = targetView;
  fitRef.current = fitCoordinates;

  const scheduleReveal = useCallback(() => {
    if (revealTimer.current) clearTimeout(revealTimer.current);
    revealTimer.current = setTimeout(() => setMapRevealed(true), 48);
  }, []);

  useEffect(
    () => () => {
      if (revealTimer.current) clearTimeout(revealTimer.current);
    },
    [],
  );

  const animateCameraTo = useCallback(
    (region: MapRegionView, durationMs: number, useFitCoordinates: boolean) => {
      const clamped = clampMapRegion(region);
      if (!isValidMapRegion(clamped)) return;
      lastReported.current = clamped;
      pendingRecenter.current = clamped;
      programmaticMove.current = true;
      const fit = useFitCoordinates ? fitRef.current : undefined;
      if (fit && fit.length >= 2) {
        mapRef.current?.fitToCoordinates(fit, {
          edgePadding: { top: 48, right: 48, bottom: 48, left: 48 },
          animated: durationMs > 0,
        });
      } else {
        mapRef.current?.animateToRegion(
          {
            latitude: clamped.latitude,
            longitude: clamped.longitude,
            latitudeDelta: clamped.latitudeDelta,
            longitudeDelta: clamped.longitudeDelta,
          },
          durationMs,
        );
      }
      setTimeout(() => {
        programmaticMove.current = false;
      }, durationMs + 80);
      mapLog("map recenter", {
        scopeKey: scopeKey ?? null,
        fitToBoundary: Boolean(fit?.length),
        ...formatView(clamped),
      });
    },
    [scopeKey],
  );

  useEffect(() => {
    mapLog("render", {
      mode: showPins ? "pins" : "heat polygons",
      mapTiles: "google-grey",
      scopeKey: scopeKey ?? null,
      markers: markers.length,
      heatCells: heatCells.length,
      litCells,
      ...formatView(view),
    });
  }, [showPins, scopeKey, markers.length, heatCells.length, litCells, view]);

  const heatDisplayLayer = useMemo(
    () => heatTier ?? resolveHeatDisplayLayer(showPins, heatCells),
    [heatTier, showPins, heatCells],
  );

  useEffect(() => {
    if (!focusTarget || lastFocusKey.current === focusTarget.key) return;
    lastFocusKey.current = focusTarget.key;
    const prevFit = fitRef.current;
    if (focusTarget.fitCoordinates?.length) {
      fitRef.current = focusTarget.fitCoordinates;
    }
    animateCameraTo(focusTarget.view, 600, Boolean(focusTarget.fitCoordinates?.length));
    if (!focusTarget.fitCoordinates?.length) {
      fitRef.current = prevFit;
    }
  }, [focusTarget, animateCameraTo]);

  const reportRegion = useCallback(
    (raw: MapRegionView, isGesture: boolean | null) => {
      if (!isValidMapRegion(raw)) return;
      const clamped = clampMapRegion(raw);
      if (mapRegionsEqual(lastReported.current, clamped)) return;
      lastReported.current = clamped;
      mapLog("region change", { isGesture, ...formatView(clamped) });
      onViewChange?.(clamped);
    },
    [onViewChange],
  );

  const handleRegionChange = useCallback(
    (region: {
      latitude: number;
      longitude: number;
      latitudeDelta: number;
      longitudeDelta: number;
    }) => {
      if (programmaticMove.current) return;
      if (!gesturingRef.current) {
        gesturingRef.current = true;
        onGestureStateChange?.(true);
      }
      if (Platform.OS !== "android") return;
      const now = Date.now();
      if (now - lastStreamAt.current < 72) return;
      lastStreamAt.current = now;
      reportRegion(
        {
          latitude: region.latitude,
          longitude: region.longitude,
          latitudeDelta: region.latitudeDelta,
          longitudeDelta: region.longitudeDelta,
        },
        true,
      );
    },
    [onGestureStateChange, reportRegion],
  );

  const handleRegionChangeComplete = useCallback(
    (
      region: {
        latitude: number;
        longitude: number;
        latitudeDelta: number;
        longitudeDelta: number;
      },
      details?: { isGesture?: boolean },
    ) => {
      gesturingRef.current = false;
      if (programmaticMove.current) {
        onGestureStateChange?.(false);
        return;
      }
      onGestureStateChange?.(false);

      const raw: MapRegionView = {
        latitude: region.latitude,
        longitude: region.longitude,
        latitudeDelta: region.latitudeDelta,
        longitudeDelta: region.longitudeDelta,
      };

      if (!isValidMapRegion(raw)) {
        programmaticMove.current = true;
        lastReported.current = JAPAN_NATIONAL_VIEW;
        mapRef.current?.animateToRegion(JAPAN_NATIONAL_VIEW, 0);
        setTimeout(() => {
          programmaticMove.current = false;
        }, 120);
        onViewChange?.(JAPAN_NATIONAL_VIEW);
        return;
      }

      const clamped = clampMapRegion(raw);
      const needsZoomSnap =
        regionExceedsJapanZoomLimit(raw) || mapRegionNeedsSnap(raw, clamped);

      if (needsZoomSnap) {
        if (mapRegionsEqual(lastReported.current, clamped)) return;
        programmaticMove.current = true;
        lastReported.current = clamped;
        mapRef.current?.animateToRegion(
          {
            latitude: clamped.latitude,
            longitude: clamped.longitude,
            latitudeDelta: clamped.latitudeDelta,
            longitudeDelta: clamped.longitudeDelta,
          },
          320,
        );
        setTimeout(() => {
          programmaticMove.current = false;
        }, 380);
        mapLog("region snap", { isGesture: details?.isGesture ?? null, ...formatView(clamped) });
        onViewChange?.(clamped);
        return;
      }

      reportRegion(
        {
          latitude: clamped.latitude,
          longitude: clamped.longitude,
          latitudeDelta: clamped.latitudeDelta,
          longitudeDelta: clamped.longitudeDelta,
        },
        details?.isGesture ?? null,
      );
    },
    [onGestureStateChange, reportRegion],
  );

  const handleRegionChangeStart = useCallback(() => {
    mapLog("region gesture start");
    if (programmaticMove.current) return;
    gesturingRef.current = true;
    onGestureStateChange?.(true);
  }, [onGestureStateChange]);

  if (!isValidMapRegion(safeView)) {
    reportError(new Error("Invalid map region"), {
      area: "map",
      action: "render",
      extra: formatView(view),
    });
  }

  const displayView = isValidMapRegion(safeView) ? safeView : JAPAN_NATIONAL_VIEW;
  const borderLodView = lodView ?? displayView;
  const prefBorderDisplay = useMemo(
    () => prefectureBorderDisplay(borderLodView, heatDisplayLayer),
    [borderLodView, heatDisplayLayer],
  );
  const landAndHeatLod = showPins
    ? prefBorderDisplay.lod
    : geometryLodForHeatLayer(heatDisplayLayer);
  const clusteredItems = useMemo(
    () => (showPins ? clusterMarkers(markers, displayView) : []),
    [showPins, markers, displayView],
  );

  return (
    <View style={styles.wrap}>
      <MapView
        ref={mapRef}
        style={[styles.map, mapRevealed ? styles.mapVisible : styles.mapHidden]}
        provider={PROVIDER_GOOGLE}
        customMapStyle={GREY_BASE_MAP_STYLE}
        minZoomLevel={japanNativeMinZoomLevel()}
        initialRegion={{
          latitude: displayView.latitude,
          longitude: displayView.longitude,
          latitudeDelta: displayView.latitudeDelta,
          longitudeDelta: displayView.longitudeDelta,
        }}
        onMapReady={() => {
          mapLog("mapview ready", {
            platform: Platform.OS,
            provider: "google",
          });
          if (pendingRecenter.current) {
            animateCameraTo(pendingRecenter.current, 0, true);
          }
          scheduleReveal();
        }}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          mapLog("mapview layout", { width: Math.round(width), height: Math.round(height) });
        }}
        onPress={() => {
          if (selectedMarkerId) onSelectMarker?.(null);
        }}
        onRegionChange={handleRegionChange}
        onRegionChangeStart={handleRegionChangeStart}
        onRegionChangeComplete={handleRegionChangeComplete}
        scrollEnabled
        zoomEnabled
        rotateEnabled={false}
        pitchEnabled={false}
        showsUserLocation={false}
        showsMyLocationButton={false}
        showsCompass={false}
        showsPointsOfInterests={false}
        showsBuildings={false}
        loadingEnabled={false}
        moveOnMarkerPress={false}
        toolbarEnabled={false}
      >
        <JapanOutsideMask />
        <NeighborLandOccluder />
        <PrefectureBordersOverlay lod={landAndHeatLod} />
        <PrefectureBorderLinesOverlay
          lod={prefBorderDisplay.lod}
          strokeWidth={prefBorderDisplay.strokeWidth}
          strokeColor={prefBorderDisplay.strokeColor}
        />
        {!showPins ? (
          <HeatMapOverlay
            view={displayView}
            geometryLod={landAndHeatLod}
            heatLayer={heatDisplayLayer}
            heatCrossfade={heatCrossfade}
            cells={heatCells}
            showLabels={showHeatLabels}
            onSelectCell={onSelectCell}
          />
        ) : (
          clusteredItems.map((item) => {
            if (item.kind === "cluster") {
              return (
                <Marker
                  key={item.id}
                  coordinate={{ latitude: item.latitude, longitude: item.longitude }}
                  anchor={{ x: 0.5, y: 0.5 }}
                  tracksViewChanges={false}
                  zIndex={5}
                  onPress={(e) => {
                    e.stopPropagation();
                    onSelectCluster?.(item.expansionView);
                  }}
                >
                  <View style={[styles.clusterOuter, { borderColor: item.color }]}>
                    <View style={[styles.clusterCircle, { backgroundColor: item.color }]}>
                      <Text style={styles.clusterCount}>{item.count}</Text>
                    </View>
                  </View>
                </Marker>
              );
            }
            const m = item.marker;
            const selected = m.id === selectedMarkerId;
            return (
              <Marker
                key={m.id}
                coordinate={{ latitude: m.latitude, longitude: m.longitude }}
                anchor={{ x: 0.5, y: 0.5 }}
                tracksViewChanges={selected}
                zIndex={selected ? 10 : 1}
                onPress={(e) => {
                  e.stopPropagation();
                  onSelectMarker?.(m);
                }}
              >
                <View
                  style={[
                    styles.pinOuter,
                    selected && [styles.pinOuterSelected, { borderColor: m.color }],
                  ]}
                >
                  <View
                    style={[
                      styles.pinCircle,
                      { backgroundColor: m.color },
                      selected && styles.pinCircleSelected,
                    ]}
                  >
                    <Ionicons
                      name={m.icon as never}
                      size={selected ? 16 : 13}
                      color="#fff"
                    />
                  </View>
                </View>
              </Marker>
            );
          })
        )}
      </MapView>
      {!mapRevealed ? (
        <View style={styles.loadingCover} pointerEvents="none">
          <View style={styles.loadingShade} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: "#0f172a" },
  map: { ...StyleSheet.absoluteFill },
  mapHidden: { opacity: 0 },
  mapVisible: { opacity: 1 },
  loadingCover: { ...StyleSheet.absoluteFill, zIndex: 2 },
  loadingShade: { flex: 1, backgroundColor: "#0f172a" },
  pinOuter: {
    padding: 2,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: "transparent",
  },
  pinOuterSelected: {
    backgroundColor: "rgba(15, 23, 42, 0.35)",
  },
  pinCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#ffffff",
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 3,
    elevation: 3,
  },
  pinCircleSelected: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  clusterOuter: {
    padding: 3,
    borderRadius: 999,
    borderWidth: 2,
    backgroundColor: "rgba(15, 23, 42, 0.35)",
  },
  clusterCircle: {
    minWidth: 30,
    height: 30,
    borderRadius: 15,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#ffffff",
  },
  clusterCount: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "800",
  },
});
