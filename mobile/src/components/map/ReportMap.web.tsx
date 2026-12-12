import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import L from "leaflet";
import {
  CircleMarker,
  MapContainer,
  Marker,
  Polygon,
  Polyline,
  useMap,
  useMapEvents,
} from "react-leaflet";
import { macroLabelCoordinate } from "../../regions/boundaries";
import { buildHeatPolygonParts } from "./heatMapPolygons";
import { heatCellFillColor } from "./heatFillStyle";
import { heatCrossfadeWeights } from "./heatCrossfade";
import { clusterMarkers } from "../../domain/mapClustering";
import {
  clampMapRegion,
  japanMinZoomLevel,
  mapRegionsEqual,
  outsideJapanMaskLeafletRings,
  OUTSIDE_MASK_COLOR,
  OUTSIDE_MASK_FILL_OPACITY,
  sanitizeMapRegion,
} from "./japanMapLimits";
import {
  MAP_FLY_DURATION_SEC,
  mapFlightActive,
  markMapFlightEnd,
  markMapFlightStart,
  markWheelZoomActivity,
  wheelZoomActive,
} from "./mapCamera.web";
import { areaLabelsForView, type AreaLabel } from "./areaLabels";
import {
  zoomForDelta,
  type HeatCellView,
  type MapFocusTarget,
  type MapRegionView,
  type ReportMapProps,
} from "./types";
import { WEB_MAP_BACKGROUND } from "./minimalMapStyle";
import { prefectureFillEntries } from "../../regions/boundaries/prefectureDisplay";
import { borderLevelForHeatLayer, borderLinesForLevel } from "./levelBorders";
import {
  heatPolygonStroke,
  prefectureBorderDisplay,
  geometryLodForHeatLayer,
  resolveHeatDisplayLayer,
} from "./mapBorderRender";

const LEAFLET_CSS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";

const FLY_EASE = 0.18;

function flyMapToRegion(map: L.Map, view: MapRegionView, duration: number) {
  const halfLat = view.latitudeDelta / 2;
  const halfLng = view.longitudeDelta / 2;
  map.flyToBounds(
    [
      [view.latitude - halfLat, view.longitude - halfLng],
      [view.latitude + halfLat, view.longitude + halfLng],
    ],
    { duration, padding: [0, 0], maxZoom: 16, easeLinearity: FLY_EASE },
  );
}

function ensureLeafletCss() {
  if (typeof document === "undefined") return;
  if (!document.getElementById("leaflet-css")) {
    const link = document.createElement("link");
    link.id = "leaflet-css";
    link.rel = "stylesheet";
    link.href = LEAFLET_CSS;
    document.head.appendChild(link);
  }
  if (!document.getElementById("leaflet-dark-map")) {
    const style = document.createElement("style");
    style.id = "leaflet-dark-map";
    style.textContent =
      "html,body,#root{width:100%;height:100%;}" +
      `.leaflet-container{background:${WEB_MAP_BACKGROUND};width:100%!important;height:100%!important;` +
      "touch-action:none;overscroll-behavior:none;}" +
      ".leaflet-top.leaflet-left,.leaflet-top.leaflet-right{top:108px;}" +
      ".cr-heat-badge{background:rgba(15,23,42,0.84);color:#f8fafc;border-radius:12px;" +
      "padding:2px 7px;font-size:11px;font-weight:800;text-align:center;white-space:nowrap;" +
      "transform:translate(-50%,-50%);cursor:pointer;box-shadow:0 2px 6px rgba(0,0,0,0.35);}" +
      ".cr-cluster-badge{display:flex;align-items:center;justify-content:center;min-width:32px;height:32px;" +
      "padding:0 6px;border-radius:999px;color:#fff;font-size:12px;font-weight:800;" +
      "border:2px solid #fff;transform:translate(-50%,-50%);cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,0.45);}" +
      ".cr-area-label-wrap{background:none!important;border:none!important;pointer-events:none!important;}" +
      ".cr-area-label{transform:translate(-50%,-50%);color:#134e4a;font-weight:700;line-height:1;" +
      "white-space:nowrap;pointer-events:none;font-family:system-ui,-apple-system,sans-serif;" +
      "text-shadow:0 0 3px #f8fafc,0 0 3px #f8fafc,1px 0 0 #f8fafc,-1px 0 0 #f8fafc,0 1px 0 #f8fafc,0 -1px 0 #f8fafc;" +
      "transition:opacity 180ms linear;}";
    document.head.appendChild(style);
  }
}

function FocusController({ focusTarget }: { focusTarget?: MapFocusTarget | null }) {
  const map = useMap();
  const lastKey = useRef<number | null>(null);
  useEffect(() => {
    if (!focusTarget || lastKey.current === focusTarget.key) return;
    lastKey.current = focusTarget.key;
    markMapFlightStart(MAP_FLY_DURATION_SEC);
    map.once("moveend", () => markMapFlightEnd());
    const fit = focusTarget.fitCoordinates;
    if (fit && fit.length >= 2) {
      const lats = fit.map((c) => c.latitude);
      const lngs = fit.map((c) => c.longitude);
      map.flyToBounds(
        [
          [Math.min(...lats), Math.min(...lngs)],
          [Math.max(...lats), Math.max(...lngs)],
        ],
        {
          duration: MAP_FLY_DURATION_SEC,
          padding: [44, 44],
          easeLinearity: FLY_EASE,
          maxZoom: 12,
        },
      );
      return;
    }
    flyMapToRegion(map, focusTarget.view, MAP_FLY_DURATION_SEC);
  }, [map, focusTarget]);
  return null;
}

function MapClickClear({ onClear }: { onClear?: () => void }) {
  useMapEvents({
    click: () => onClear?.(),
  });
  return null;
}

/**
 * Block browser page zoom/scroll over the map; Leaflet `scrollWheelZoom` does the actual zoom.
 * (A second custom zoom layer + gesture handlers caused pinch/scroll to fight and bounce.)
 */
function WebMapWheelZoom() {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    if (!map.scrollWheelZoom.enabled()) {
      map.scrollWheelZoom.enable();
    }

    const pointerOnMap = (clientX: number, clientY: number): boolean => {
      const top = document.elementFromPoint(clientX, clientY);
      return Boolean(top && container.contains(top));
    };

    const onWheel = (e: WheelEvent) => {
      if (!pointerOnMap(e.clientX, e.clientY)) return;
      markWheelZoomActivity();
      e.preventDefault();
    };

    const blockPageGesture = (e: Event) => {
      const target = e.target as Node | null;
      if (!target || !container.contains(target)) return;
      e.preventDefault();
    };

    window.addEventListener("wheel", onWheel, { passive: false, capture: true });
    container.addEventListener("gesturestart", blockPageGesture, { passive: false });
    container.addEventListener("gesturechange", blockPageGesture, { passive: false });

    return () => {
      window.removeEventListener("wheel", onWheel, { capture: true });
      container.removeEventListener("gesturestart", blockPageGesture);
      container.removeEventListener("gesturechange", blockPageGesture);
    };
  }, [map]);
  return null;
}

/** Leaflet keeps an internal pixel size until invalidateSize — fixes the “map in a box” web glitch. */
function MapInvalidateOnResize() {
  const map = useMap();
  useEffect(() => {
    const el = map.getContainer().parentElement ?? map.getContainer();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let lastWidth = 0;
    let lastHeight = 0;
    const fix = () => {
      if (mapFlightActive()) return;
      const width = el.clientWidth;
      const height = el.clientHeight;
      if (Math.abs(width - lastWidth) < 2 && Math.abs(height - lastHeight) < 2) return;
      lastWidth = width;
      lastHeight = height;
      map.invalidateSize({ animate: false });
    };
    const scheduleFix = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(fix, 200);
    };
    scheduleFix();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(scheduleFix) : null;
    ro?.observe(el);
    return () => {
      if (timer) clearTimeout(timer);
      ro?.disconnect();
    };
  }, [map]);
  return null;
}

function ViewReporter({
  onViewChange,
  onGestureStateChange,
}: {
  onViewChange?: ReportMapProps["onViewChange"];
  onGestureStateChange?: ReportMapProps["onGestureStateChange"];
}) {
  const map = useMap();
  const lastReported = useRef<MapRegionView | null>(null);
  const reportTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gestureEndTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(() => {
    let disposed = false;
    const start = () => {
      if (disposed) return;
      if (gestureEndTimer.current) {
        clearTimeout(gestureEndTimer.current);
        gestureEndTimer.current = null;
      }
      onGestureStateChange?.(true);
    };
    const scheduleGestureEnd = () => {
      if (gestureEndTimer.current) clearTimeout(gestureEndTimer.current);
      gestureEndTimer.current = setTimeout(() => {
        gestureEndTimer.current = null;
        if (!disposed && !wheelZoomActive()) onGestureStateChange?.(false);
      }, 300);
    };
    const reportNow = () => {
      if (disposed) return;
      if (!onViewChange) {
        scheduleGestureEnd();
        return;
      }
      let raw: MapRegionView;
      try {
        const container = map.getContainer();
        if (!container?.isConnected) return;
        const center = map.getCenter();
        const bounds = map.getBounds();
        raw = {
          latitude: center.lat,
          longitude: center.lng,
          latitudeDelta: bounds.getNorth() - bounds.getSouth(),
          longitudeDelta: bounds.getEast() - bounds.getWest(),
        };
      } catch {
        return;
      }
      const next = sanitizeMapRegion(clampMapRegion(raw));
      // moveend already waits until the pinch or button zoom settles.
      // Holding the report while a flight flag is stuck kept the heat tier
      // on the national regions after the camera had zoomed in.
      if (lastReported.current && mapRegionsEqual(lastReported.current, next)) {
        scheduleGestureEnd();
        return;
      }
      lastReported.current = next;
      onViewChange(next);
      scheduleGestureEnd();
    };
    const reportSoon = () => {
      if (reportTimer.current) clearTimeout(reportTimer.current);
      reportTimer.current = setTimeout(() => {
        reportTimer.current = null;
        reportNow();
      }, 80);
    };
    map.on("movestart", start);
    map.on("zoomstart", start);
    map.on("zoom", reportSoon);
    map.on("move", reportSoon);
    map.on("zoomend", reportNow);
    map.on("moveend", reportNow);
    return () => {
      disposed = true;
      if (reportTimer.current) clearTimeout(reportTimer.current);
      if (gestureEndTimer.current) clearTimeout(gestureEndTimer.current);
      map.off("movestart", start);
      map.off("zoomstart", start);
      map.off("zoom", reportSoon);
      map.off("move", reportSoon);
      map.off("zoomend", reportNow);
      map.off("moveend", reportNow);
    };
  }, [map, onViewChange, onGestureStateChange]);
  return null;
}

function ZoomController({
  zoomCommand,
}: {
  zoomCommand?: ReportMapProps["zoomCommand"];
}) {
  const map = useMap();
  const lastKey = useRef<number | null>(null);
  useEffect(() => {
    if (!zoomCommand || lastKey.current === zoomCommand.key) return;
    lastKey.current = zoomCommand.key;
    const next = Math.max(
      map.getMinZoom(),
      Math.min(map.getMaxZoom(), map.getZoom() + zoomCommand.delta),
    );
    markMapFlightStart(0.28);
    map.once("moveend", () => markMapFlightEnd());
    map.flyTo(map.getCenter(), next, { duration: 0.28, easeLinearity: 0.25 });
  }, [map, zoomCommand]);
  return null;
}

function badgeIcon(count: number, color: string) {
  return L.divIcon({
    className: "",
    html: `<div class="cr-heat-badge" style="border:1.5px solid ${color}">${count}</div>`,
    iconSize: [0, 0],
  });
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    if (ch === "&") return "&amp;";
    if (ch === "<") return "&lt;";
    if (ch === ">") return "&gt;";
    if (ch === '"') return "&quot;";
    return "&#39;";
  });
}

function areaLabelIcon(label: AreaLabel) {
  return L.divIcon({
    className: "cr-area-label-wrap",
    html:
      `<div class="cr-area-label" style="opacity:${label.opacity};font-size:${label.fontSize}px">` +
      `${escapeHtml(label.text)}</div>`,
    iconSize: [0, 0],
  });
}

/** Names follow the camera. Recomputed when a pinch ends, not on every frame. */
function AreaNameLabels({
  layer,
  locale,
}: {
  layer: "macro" | "prefecture" | "municipality" | "pins";
  locale: string;
}) {
  const map = useMap();
  const [labels, setLabels] = useState<AreaLabel[]>([]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let waits = 0;
    const update = () => {
      if (wheelZoomActive() && waits < 8) {
        waits += 1;
        if (timer) clearTimeout(timer);
        timer = setTimeout(update, 160);
        return;
      }
      const size = map.getSize();
      if ((size.x < 2 || size.y < 2) && waits < 30) {
        waits += 1;
        if (timer) clearTimeout(timer);
        timer = setTimeout(update, 80);
        return;
      }
      waits = 0;
      const bounds = map.getBounds();
      const center = map.getCenter();
      setLabels(
        areaLabelsForView(
          {
            latitude: center.lat,
            longitude: center.lng,
            latitudeDelta: Math.abs(bounds.getNorth() - bounds.getSouth()),
            longitudeDelta: Math.abs(bounds.getEast() - bounds.getWest()),
          },
          layer,
          locale,
          size.x,
          size.y,
        ),
      );
    };
    update();
    map.on("zoom", update);
    map.on("moveend", update);
    map.on("zoomend", update);
    map.on("resize", update);
    // The first camera fly can finish before this listener exists. Poll until
    // the map has a real size so names are on screen without a touch.
    const poll = setInterval(update, 300);
    const stopPoll = setTimeout(() => clearInterval(poll), 5000);
    return () => {
      if (timer) clearTimeout(timer);
      clearInterval(poll);
      clearTimeout(stopPoll);
      map.off("zoom", update);
      map.off("moveend", update);
      map.off("zoomend", update);
      map.off("resize", update);
    };
  }, [map, layer, locale]);
  return (
    <>
      {labels.map((label) => (
        <Marker
          key={label.id}
          position={[label.latitude, label.longitude]}
          icon={areaLabelIcon(label)}
          interactive={false}
          keyboard={false}
        />
      ))}
    </>
  );
}

function clusterIcon(_count: number, color: string) {
  return L.divIcon({
    className: "",
    html: `<div class="cr-cluster-badge" style="background:${color}"></div>`,
    iconSize: [0, 0],
  });
}

/** Web map — administrative-region heat polygons; color-coded pins when zoomed in. */
export default function ReportMap({
  view,
  lodView,
  recenterView,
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
  zoomCommand,
  userLocation,
  locale = "en",
}: ReportMapProps) {
  useEffect(ensureLeafletCss, []);
  const [mapRevealed, setMapRevealed] = useState(false);
  const [mapMounted, setMapMounted] = useState(false);
  const handleHostLayout = useCallback((e: { nativeEvent: { layout: { width: number; height: number } } }) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) setMapMounted(true);
  }, []);
  /** Native map uses `initialRegion` + gestures; web must not pin center/zoom to {@link recenterView} (scope camera). */
  const displayView = useMemo(
    () => sanitizeMapRegion(clampMapRegion(view)),
    [view],
  );
  const zoom = zoomForDelta(displayView.longitudeDelta);

  const viewRef = useRef(view);
  viewRef.current = view;
  const [clusterView, setClusterView] = useState(view);
  const handleGesture = useCallback(
    (active: boolean) => {
      if (!active) setClusterView(viewRef.current);
      onGestureStateChange?.(active);
    },
    [onGestureStateChange],
  );
  const clusteredItems = useMemo(
    () => (showPins ? clusterMarkers(markers, clusterView) : []),
    [showPins, markers, clusterView],
  );

  const outsideMaskRings = useMemo(() => outsideJapanMaskLeafletRings(), []);
  const heatDisplayLayer = useMemo(
    () => heatTier ?? resolveHeatDisplayLayer(showPins, heatCells),
    [heatTier, showPins, heatCells],
  );
  const borderLodView = lodView ?? view;
  const prefBorderDisplay = useMemo(
    () => prefectureBorderDisplay(borderLodView, heatDisplayLayer),
    [borderLodView, heatDisplayLayer],
  );
  const landAndHeatLod = showPins
    ? prefBorderDisplay.lod
    : geometryLodForHeatLayer(heatDisplayLayer);
  const pathSmoothFactor = useMemo(() => {
    if (heatDisplayLayer === "macro") return 2.8;
    if (heatDisplayLayer === "prefecture") return 0.45;
    if (heatDisplayLayer === "municipality") return 0.15;
    return 0.1;
  }, [heatDisplayLayer]);

  const prefectureFills = useMemo(
    () => prefectureFillEntries(landAndHeatLod),
    [landAndHeatLod],
  );
  const borderLevel = borderLevelForHeatLayer(heatDisplayLayer);
  const borderViewKey =
    borderLevel === "municipality"
      ? `${borderLodView.latitude.toFixed(2)}:${borderLodView.longitude.toFixed(2)}:${borderLodView.latitudeDelta.toFixed(2)}`
      : borderLevel;
  const prefectureLines = useMemo(
    () => borderLinesForLevel(borderLevel, borderLodView),
    // Quantized key, not the view object: a new view each render was rebuilding lines.
    [borderLevel, borderViewKey],
  );

  const heatPolygonParts = useMemo(
    () => buildHeatPolygonParts(heatCells, landAndHeatLod),
    [heatCells, landAndHeatLod],
  );
  const outgoingHeatLod = heatCrossfade
    ? geometryLodForHeatLayer(heatCrossfade.fromLayer)
    : landAndHeatLod;
  const outgoingHeatPolygonParts = useMemo(
    () =>
      heatCrossfade
        ? buildHeatPolygonParts(heatCrossfade.fromCells, outgoingHeatLod)
        : [],
    [heatCrossfade, outgoingHeatLod],
  );
  const heatFillWeights = heatCrossfade
    ? heatCrossfadeWeights(heatCrossfade.progress)
    : { incoming: 1, outgoing: 0 };

  const labelBadges = useMemo(() => {
    if (!showHeatLabels || showPins) return [];
    const macroLabeled = new Set<string>();
    return heatPolygonParts.flatMap((entry) => {
      if (entry.cell.count <= 0) return [];
      let coordinate = entry.label;
      if (entry.cell.layer === "macro") {
        if (macroLabeled.has(entry.cell.id)) return [];
        macroLabeled.add(entry.cell.id);
        coordinate = macroLabelCoordinate(entry.cell.id);
      }
      if (!coordinate) return [];
      return [{ cell: entry.cell, coordinate }];
    });
  }, [heatPolygonParts, showHeatLabels, showPins]);

  const mapRef = useRef<L.Map | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => {
      setMapRevealed(true);
      mapRef.current?.invalidateSize({ animate: false });
    }, 80);
    return () => clearTimeout(timer);
  }, []);

  return (
    <View style={styles.host} onLayout={handleHostLayout}>
      {mapMounted ? (
      <MapContainer
        ref={mapRef}
        center={[displayView.latitude, displayView.longitude]}
        zoom={zoom}
        minZoom={japanMinZoomLevel()}
        zoomSnap={0}
        zoomDelta={1}
        wheelPxPerZoomLevel={110}
        scrollWheelZoom
        touchZoom
        doubleClickZoom="center"
        dragging
        style={{ height: "100%", width: "100%", backgroundColor: WEB_MAP_BACKGROUND }}
        attributionControl={false}
        zoomControl={false}
        fadeAnimation
        zoomAnimation
        whenReady={() => {
          mapRef.current?.invalidateSize({ animate: false });
        }}
      >
        <Polygon
          positions={outsideMaskRings.map((ring) =>
            ring.map((p) => [p.latitude, p.longitude] as [number, number]),
          )}
          pathOptions={{
            color: "transparent",
            fillColor: OUTSIDE_MASK_COLOR,
            fillOpacity: OUTSIDE_MASK_FILL_OPACITY,
            fillRule: "evenodd",
            weight: 0,
          }}
          interactive={false}
        />
        {heatDisplayLayer === "macro"
          ? null
          : prefectureFills.flatMap((entry) =>
          entry.rings.map((ring, ringIndex) => (
            <Polygon
              key={`pref-fill-${entry.code}-${ringIndex}`}
              positions={ring.map((p) => [p.latitude, p.longitude] as [number, number])}
              pathOptions={{
                color: "transparent",
                fillColor: "#e7f8f4",
                fillOpacity: 0.35,
                weight: 0,
              }}
              interactive={false}
            />
          )),
        )}
        {prefectureLines.map((line, index) => (
          <Polyline
            key={`pref-line-${prefBorderDisplay.lod}-${index}`}
            positions={line.map((p) => [p.latitude, p.longitude] as [number, number])}
            pathOptions={{
              color: prefBorderDisplay.strokeColor,
              weight: prefBorderDisplay.strokeWidth,
            }}
            interactive={false}
          />
        ))}
        <MapInvalidateOnResize />
        <WebMapWheelZoom />
        <ZoomController zoomCommand={zoomCommand} />
        <FocusController focusTarget={focusTarget} />
        <MapClickClear onClear={() => onSelectMarker?.(null)} />
        <AreaNameLabels layer={heatDisplayLayer} locale={locale} />
        <ViewReporter
          onViewChange={onViewChange}
          onGestureStateChange={handleGesture}
        />
        {userLocation ? (
          <CircleMarker
            center={[userLocation.latitude, userLocation.longitude]}
            radius={8}
            pathOptions={{
              color: "#ffffff",
              weight: 3,
              fillColor: "#0ea5e9",
              fillOpacity: 1,
            }}
            interactive={false}
          />
        ) : null}
        {!showPins &&
          heatFillWeights.outgoing > 0.02 &&
          outgoingHeatPolygonParts.flatMap((entry) => {
            const isLit = entry.cell.count > 0;
            const stroke = heatPolygonStroke(entry.cell, view, isLit, heatCrossfade!.fromLayer);
            const fill = heatCellFillColor(entry.cell, isLit, heatFillWeights.outgoing);
            return entry.rings.map((ring, ringIndex) => (
              <Polygon
                key={`out-${entry.cell.id}-${entry.partId}-${ringIndex}`}
                positions={ring.map((p) => [p.latitude, p.longitude] as [number, number])}
                pathOptions={
                  {
                    color: stroke.color,
                    fillColor: fill,
                    fillOpacity: 1,
                    weight: stroke.width,
                    smoothFactor: pathSmoothFactor,
                  } as L.PathOptions
                }
                interactive={false}
              />
            ));
          })}
        {!showPins &&
          heatPolygonParts.flatMap((entry) => {
            const isLit = entry.cell.count > 0;
            const stroke = heatPolygonStroke(entry.cell, view, isLit, heatDisplayLayer);
            const fill = heatCellFillColor(entry.cell, isLit, heatFillWeights.incoming);
            return entry.rings.map((ring, ringIndex) => (
              <Polygon
                key={`in-${entry.cell.id}-${entry.partId}-${ringIndex}`}
                positions={ring.map((p) => [p.latitude, p.longitude] as [number, number])}
                pathOptions={
                  {
                    color: stroke.color,
                    fillColor: fill,
                    fillOpacity: 1,
                    weight: stroke.width,
                    smoothFactor: pathSmoothFactor,
                  } as L.PathOptions
                }
                interactive={Boolean(
                  onSelectCell && heatFillWeights.incoming > 0.35,
                )}
                eventHandlers={
                  onSelectCell && heatFillWeights.incoming > 0.35
                    ? {
                        click: (event) => {
                          const original = (event as { originalEvent?: Event }).originalEvent;
                          if (original) L.DomEvent.stopPropagation(original);
                          onSelectCell(entry.cell);
                        },
                      }
                    : undefined
                }
              />
            ));
          })}
        {!showPins &&
          heatFillWeights.incoming > 0.5 &&
          labelBadges.map(({ cell, coordinate }) => (
            <Marker
              key={`${cell.id}-badge`}
              position={[coordinate.latitude, coordinate.longitude]}
              icon={badgeIcon(cell.count, cell.color)}
              eventHandlers={
                onSelectCell ? { click: () => onSelectCell(cell) } : undefined
              }
            />
          ))}
        {showPins &&
          clusteredItems.map((item) => {
            if (item.kind === "cluster") {
              return (
                <Marker
                  key={item.id}
                  position={[item.latitude, item.longitude]}
                  icon={clusterIcon(item.count, item.color)}
                  eventHandlers={
                    onSelectCluster
                      ? {
                          click: (e) => {
                            L.DomEvent.stopPropagation(e);
                            onSelectCluster(item.expansionView);
                          },
                        }
                      : undefined
                  }
                />
              );
            }
            const m = item.marker;
            const selected = m.id === selectedMarkerId;
            return (
              <CircleMarker
                key={m.id}
                center={[m.latitude, m.longitude]}
                radius={selected ? 11 : 8}
                pathOptions={{
                  color: "#ffffff",
                  weight: selected ? 3 : 1.5,
                  fillColor: m.color,
                  fillOpacity: 0.95,
                }}
                eventHandlers={
                  onSelectMarker
                    ? {
                        click: (e) => {
                          L.DomEvent.stopPropagation(e);
                          onSelectMarker(m);
                        },
                      }
                    : undefined
                }
              />
            );
          })}
      </MapContainer>
      ) : null}
      {!mapRevealed ? <View style={styles.revealCover} pointerEvents="none" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    ...StyleSheet.absoluteFill,
    backgroundColor: WEB_MAP_BACKGROUND,
    overflow: "hidden",
  },
  revealCover: {
    ...StyleSheet.absoluteFill,
    backgroundColor: WEB_MAP_BACKGROUND,
    zIndex: 500,
  },
});
