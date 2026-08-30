import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";
import { reportError } from "../../errors/reportError";
import HeatMapOverlay from "./HeatMapOverlay";
import JapanOutsideMask from "./JapanOutsideMask";
import { MINIMAL_MAP_STYLE } from "./minimalMapStyle";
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

/** MapView with optional administrative-region heat polygons. */
export default function ReportMap({
  view,
  recenterView,
  fitCoordinates,
  markers,
  heatCells = [],
  showPins,
  showHeatLabels = false,
  onViewChange,
  scopeKey,
}: ReportMapProps) {
  const mapRef = useRef<MapView>(null);
  const lastReported = useRef<MapRegionView>(view);
  const pendingRecenter = useRef<MapRegionView | null>(null);
  const programmaticMove = useRef(false);
  const revealTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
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

  useEffect(() => {
    setMapRevealed(false);
  }, [scopeKey]);

  useEffect(
    () => () => {
      if (revealTimer.current) clearTimeout(revealTimer.current);
    },
    [],
  );

  const applyRecenter = useCallback((region: MapRegionView, durationMs: number) => {
    const clamped = clampMapRegion(region);
    if (!isValidMapRegion(clamped)) return;
    lastReported.current = clamped;
    pendingRecenter.current = clamped;
    programmaticMove.current = true;
    const fit = fitRef.current;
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
  }, [scopeKey]);

  useEffect(() => {
    mapLog("render", {
      mode: showPins ? "pins" : "heat polygons",
      mapTiles: "visible (MapView)",
      scopeKey: scopeKey ?? null,
      markers: markers.length,
      heatCells: heatCells.length,
      litCells,
      mapType: "google-minimal",
      ...formatView(view),
    });
  }, [showPins, scopeKey, markers.length, heatCells.length, litCells, view]);

  useEffect(() => {
    if (!scopeKey) return;
    applyRecenter(targetRef.current, 350);
  }, [scopeKey, applyRecenter]);

  const applyRegionUpdate = useCallback(
    (
      region: {
        latitude: number;
        longitude: number;
        latitudeDelta: number;
        longitudeDelta: number;
      },
      details?: { isGesture?: boolean },
      forceSnap = false,
    ) => {
      if (programmaticMove.current) return;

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
      const needsSnap =
        forceSnap || regionExceedsJapanZoomLimit(raw) || mapRegionNeedsSnap(raw, clamped);

      if (needsSnap) {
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
          0,
        );
        setTimeout(() => {
          programmaticMove.current = false;
        }, 120);
        mapLog("region snap", { isGesture: details?.isGesture ?? null, ...formatView(clamped) });
        onViewChange?.(clamped);
        return;
      }

      if (mapRegionsEqual(lastReported.current, clamped)) return;
      lastReported.current = clamped;
      mapLog("region change", { isGesture: details?.isGesture ?? null, ...formatView(clamped) });
      onViewChange?.(clamped);
    },
    [onViewChange],
  );

  const handleRegionChange = useCallback(
    (
      region: {
        latitude: number;
        longitude: number;
        latitudeDelta: number;
        longitudeDelta: number;
      },
      details?: { isGesture?: boolean },
    ) => applyRegionUpdate(region, details, true),
    [applyRegionUpdate],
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
    ) => applyRegionUpdate(region, details, false),
    [applyRegionUpdate],
  );

  const handleRegionChangeStart = useCallback(() => {
    mapLog("region gesture start");
  }, []);

  if (!isValidMapRegion(safeView)) {
    reportError(new Error("Invalid map region"), {
      area: "map",
      action: "render",
      extra: formatView(view),
    });
  }

  const displayView = isValidMapRegion(safeView) ? safeView : JAPAN_NATIONAL_VIEW;

  return (
    <View style={styles.wrap}>
      <MapView
        ref={mapRef}
        style={[styles.map, mapRevealed ? styles.mapVisible : styles.mapHidden]}
        provider={PROVIDER_GOOGLE}
        customMapStyle={MINIMAL_MAP_STYLE}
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
            applyRecenter(pendingRecenter.current, 0);
          }
          scheduleReveal();
        }}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          mapLog("mapview layout", { width: Math.round(width), height: Math.round(height) });
        }}
        onRegionChangeStart={handleRegionChangeStart}
        onRegionChange={handleRegionChange}
        onRegionChangeComplete={handleRegionChangeComplete}
        scrollEnabled
        zoomEnabled
        rotateEnabled={false}
        pitchEnabled={false}
        showsUserLocation={false}
        showsMyLocationButton={false}
        showsCompass={false}
        showsPointsOfInterest={false}
        showsBuildings={false}
        loadingEnabled={false}
        moveOnMarkerPress={false}
        toolbarEnabled={false}
      >
        <JapanOutsideMask />
        {!showPins ? (
          <HeatMapOverlay cells={heatCells} showLabels={showHeatLabels} />
        ) : (
          markers.map((m) => (
            <Marker
              key={m.id}
              coordinate={{ latitude: m.latitude, longitude: m.longitude }}
              tracksViewChanges={false}
            />
          ))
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
  map: { ...StyleSheet.absoluteFillObject },
  mapHidden: { opacity: 0 },
  mapVisible: { opacity: 1 },
  loadingCover: { ...StyleSheet.absoluteFillObject, zIndex: 2 },
  loadingShade: { flex: 1, backgroundColor: "#0f172a" },
});
