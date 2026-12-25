import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import L from "leaflet";
import {
  CircleMarker,
  MapContainer,
  Marker,
  Polygon,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";
import { macroLabelCoordinate } from "../../regions/boundaries";
import { JAPAN_NATIONAL } from "../../regions/catalog";
import { buildHeatPolygonParts } from "./heatMapPolygons";
import { heatCellFillColor, heatOverlayOpacity } from "./heatFillStyle";
import { heatCrossfadeWeights } from "./heatCrossfade";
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
import { clampMapRegion, mapRegionsEqual, sanitizeMapRegion } from "./japanMapLimits";
import {
  installLeafletPinchLock,
  japanFillZoom,
  japanFitCenter,
  japanFrameBounds,
  LEAFLET_PINCH_CSS,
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
  issueIconColor,
  issueIconHtml,
  streetTileUrlFor,
  streetTilesAroundView,
  municipalityPrefecturesNeeded,
} from "../../../../packages/map/src/index";
import {
  MAP_FLY_DURATION_SEC,
  mapFlightActive,
  markMapFlightEnd,
  markMapFlightStart,
  markWheelZoomActivity,
  wheelZoomActive,
} from "./mapCamera.web";
import { areaLabelsForView, countsByAreaId, type AreaLabel } from "./areaLabels";
import {
  zoomForDelta,
  type HeatCellView,
  type MapFocusTarget,
  type MapRegionView,
  type ReportMapProps,
} from "./types";
import {
  loadMunicipalitiesForPrefectures,
  loadPrefectureBoundaries,
  subscribeMunicipalityBoundaries,
  subscribePrefectureBoundaries,
} from "../../regions/boundaries";
import { LEAFLET_CSS } from "./leafletCss";

import {
  heatPolygonStroke,
  geometryLodForHeatLayer,
  resolveHeatDisplayLayer,
} from "./mapBorderRender";

installLeafletPinchLock(L);
if (typeof window !== "undefined") {
  (window as Window & { __CR_JAPAN_LAND?: unknown }).__CR_JAPAN_LAND = japanLandFillRings();
}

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
    const style = document.createElement("style");
    style.id = "leaflet-css";
    style.textContent = LEAFLET_CSS;
    document.head.appendChild(style);
  }
  if (!document.getElementById("leaflet-dark-map")) {
    const style = document.createElement("style");
    style.id = "leaflet-dark-map";
    style.textContent =
      "html,body,#root{width:100%;height:100%;}" +
      ".leaflet-container{background:#0b1220!important;width:100%!important;height:100%!important;" +
      "touch-action:none;overscroll-behavior:none;}" +
      ".leaflet-top.leaflet-left,.leaflet-top.leaflet-right{top:108px;}" +
      LEAFLET_PINCH_CSS +
      ".leaflet-bottom.leaflet-right{bottom:28px;}" +
      ".leaflet-control-attribution{font-size:9px;line-height:1.2;background:rgba(15,23,42,0.72);color:#e2e8f0;max-width:140px;}" +
      ".leaflet-control-attribution a{color:#93c5fd;}" +
      ".cr-heat-badge{background:rgba(15,23,42,0.84);color:#f8fafc;border-radius:12px;" +
      "padding:2px 7px;font-size:11px;font-weight:800;text-align:center;white-space:nowrap;" +
      "transform:translate(-50%,-50%);cursor:pointer;box-shadow:0 2px 6px rgba(0,0,0,0.35);}" +
      ".cr-area-label-wrap{background:none!important;border:none!important;pointer-events:none!important;}" +
      ".cr-area-label{transform:translate(-50%,-50%);color:#e8eef7;font-weight:600;line-height:1;" +
      "white-space:nowrap;pointer-events:none;letter-spacing:0.01em;" +
      "font-family:system-ui,-apple-system,'Hiragino Sans','Noto Sans JP',sans-serif;" +
      "text-shadow:0 0 4px rgba(11,18,32,0.95),0 1px 2px #0b1220,1px 0 0 #0b1220,-1px 0 0 #0b1220,0 1px 0 #0b1220,0 -1px 0 #0b1220;" +
      "transition:opacity 180ms linear;}" +
      ".leaflet-div-icon.cr-issue-icon{background:none!important;border:none!important;" +
      "width:auto!important;height:auto!important;}";
    document.head.appendChild(style);
  }
}
ensureLeafletCss();

function MapDebugBind() {
  const map = useMap();
  useEffect(() => {
    (window as Window & { __CR_LEAFLET_MAP?: L.Map }).__CR_LEAFLET_MAP = map;
    return () => {
      const w = window as Window & { __CR_LEAFLET_MAP?: L.Map };
      if (w.__CR_LEAFLET_MAP === map) w.__CR_LEAFLET_MAP = undefined;
    };
  }, [map]);
  return null;
}

function dropStreetTiles(map: L.Map) {
  map.eachLayer((layer) => {
    if (layer instanceof L.TileLayer) map.removeLayer(layer);
  });
}

function issueDivIcon(type: string, color: string, selected: boolean): L.DivIcon {
  const size = selected ? ISSUE_ICON_SIZE_SELECTED : ISSUE_ICON_SIZE;
  return L.divIcon({
    className: "cr-issue-icon",
    html: issueIconHtml(type, issueIconColor(type, color), selected),
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function warmStreetTiles(map: L.Map) {
  const center = map.getCenter();
  const bounds = map.getBounds();
  const view = {
    latitude: center.lat,
    longitude: center.lng,
    latitudeDelta: bounds.getNorth() - bounds.getSouth(),
    longitudeDelta: bounds.getEast() - bounds.getWest(),
  };
  const zoom = Math.round(map.getZoom() + (STREET_TILE_LEAFLET_OPTIONS.detectRetina ? 1 : 0));
  for (const coord of streetTilesAroundView(view, STREET_TILE_WARM_EXTRA, zoom)) {
    const img = new Image();
    img.decoding = "async";
    img.src = streetTileUrlFor(coord);
  }
}

type CrHeatWindow = Window & {
  __CR_JAPAN_LAND?: unknown;
  __CR_JAPAN_BACKDROP_HEAT?: Array<{
    fillColor: string;
    fillOpacity: number;
    rings: Array<Array<{ lat: number; lng: number }>>;
  }>;
};

function publishJapanLandRings() {
  if (typeof window === "undefined") return;
  (window as CrHeatWindow).__CR_JAPAN_LAND = japanLandFillRings();
}

function publishJapanBackdropHeat(
  parts: Array<{
    cell: HeatCellView;
    rings: Array<Array<{ latitude: number; longitude: number }>>;
  }>,
) {
  if (typeof window === "undefined") return;
  const macros = parts.filter((entry) => entry.cell.layer === "macro");
  if (!macros.length) return;
  (window as CrHeatWindow).__CR_JAPAN_BACKDROP_HEAT = macros.map((entry) => ({
    fillColor: heatCellFillColor(entry.cell, entry.cell.count > 0, 1),
    fillOpacity: heatOverlayOpacity(entry.cell.count, 1),
    rings: entry.rings.map((ring) => ring.map((p) => ({ lat: p.latitude, lng: p.longitude }))),
  }));
}

function JapanLandFill() {
  const map = useMap();
  useLayoutEffect(() => {
    if (!map.getPane("cr-land")) {
      const pane = map.createPane("cr-land");
      pane.style.zIndex = "140";
    }
    publishJapanLandRings();
  }, [map]);
  const positions = useMemo(
    () => [
      [
        [JAPAN_LAND_BOX.minLat, JAPAN_LAND_BOX.minLng],
        [JAPAN_LAND_BOX.minLat, JAPAN_LAND_BOX.maxLng],
        [JAPAN_LAND_BOX.maxLat, JAPAN_LAND_BOX.maxLng],
        [JAPAN_LAND_BOX.maxLat, JAPAN_LAND_BOX.minLng],
      ] as [number, number][],
    ],
    [],
  );
  return (
    <Polygon
      pane="cr-land"
      positions={positions}
      pathOptions={{
        className: "cr-japan-land-fill",
        color: "transparent",
        fillColor: DARK_TILE_LAND_COLOR,
        fillOpacity: 1,
        weight: 0,
      }}
      interactive={false}
    />
  );
}

function ensureStreetHeatPanes(map: L.Map) {
  if (!map.getPane("cr-land")) {
    const land = map.createPane("cr-land");
    land.style.zIndex = "140";
  }
  if (!map.getPane("cr-heat")) {
    const heat = map.createPane("cr-heat");
    heat.style.zIndex = "350";
    heat.style.pointerEvents = "none";
  }
  if (!map.getPane("cr-street")) {
    const street = map.createPane("cr-street");
    street.style.zIndex = "250";
  }
}

function setStreetHeatFade(map: L.Map, street: boolean, snap: boolean) {
  ensureStreetHeatPanes(map);
  const el = map.getContainer();
  el.classList.toggle("cr-streets-snap", snap);
  el.classList.toggle("cr-streets", street);
  const heatPane = map.getPane("cr-heat");
  if (heatPane) heatPane.style.pointerEvents = street ? "none" : "auto";
  if (snap) void el.offsetWidth;
}

function StreetHeatFade({
  street,
  instant,
  instantKey,
  onMountStreet,
}: {
  street: boolean;
  instant: boolean;
  instantKey?: number | null;
  onMountStreet: (mount: boolean) => void;
}) {
  const map = useMap();
  const first = useRef(true);
  const lastSnapKey = useRef<number | null>(null);
  useLayoutEffect(() => {
    ensureStreetHeatPanes(map);
    const snap =
      first.current || (instant && instantKey != null && instantKey !== lastSnapKey.current);
    if (instant && instantKey != null) lastSnapKey.current = instantKey;
    if (snap) {
      first.current = false;
      onMountStreet(street);
      setStreetHeatFade(map, street, true);
      return;
    }
    if (street) {
      onMountStreet(true);
      setStreetHeatFade(map, false, true);
      let frames = 0;
      let frame = 0;
      const waitPaint = () => {
        frames += 1;
        if (frames < 3) {
          frame = window.requestAnimationFrame(waitPaint);
          return;
        }
        setStreetHeatFade(map, true, false);
      };
      frame = window.requestAnimationFrame(waitPaint);
      return () => window.cancelAnimationFrame(frame);
    }
    setStreetHeatFade(map, false, false);
    const hide = window.setTimeout(() => onMountStreet(false), STREET_CROSSFADE_MS);
    return () => window.clearTimeout(hide);
  }, [instant, instantKey, map, onMountStreet, street]);
  return null;
}

function StreetTileWarm({ enabled }: { enabled: boolean }) {
  const map = useMap();
  useMapEvents({
    moveend: () => {
      if (enabled && STREET_TILE_WARM_EXTRA > 0) warmStreetTiles(map);
    },
  });
  useEffect(() => {
    if (enabled && STREET_TILE_WARM_EXTRA > 0) warmStreetTiles(map);
  }, [enabled, map]);
  return null;
}

function FocusController({ focusTarget }: { focusTarget?: MapFocusTarget | null }) {
  const map = useMap();
  const lastKey = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (!focusTarget || lastKey.current === focusTarget.key) return;
    lastKey.current = focusTarget.key;
    const fit = focusTarget.fitCoordinates;
    const national =
      !fit &&
      Math.abs(focusTarget.view.longitudeDelta - JAPAN_NATIONAL.longitudeDelta) < 0.01 &&
      Math.abs(focusTarget.view.latitude - JAPAN_NATIONAL.latitude) < 0.05;
    if (national || focusTarget.instant) {
      dropStreetTiles(map);
      setStreetHeatFade(map, false, true);
      if (national) {
        const size = map.getSize();
        const zoom = japanFillZoom(Math.max(size.x, 2), Math.max(size.y, 2));
        const center = japanFitCenter();
        map.setMinZoom(zoom);
        map.setView([center.latitude, center.longitude], zoom, { animate: false });
      } else if (fit && fit.length >= 2) {
        const lats = fit.map((c) => c.latitude);
        const lngs = fit.map((c) => c.longitude);
        map.fitBounds(
          [
            [Math.min(...lats), Math.min(...lngs)],
            [Math.max(...lats), Math.max(...lngs)],
          ],
          { padding: [44, 44], maxZoom: 12, animate: false },
        );
      } else {
        const z = zoomForDelta(focusTarget.view.longitudeDelta);
        map.setView([focusTarget.view.latitude, focusTarget.view.longitude], z, { animate: false });
      }
      markMapFlightEnd();
      return;
    }
    markMapFlightStart(MAP_FLY_DURATION_SEC);
    map.once("moveend", () => markMapFlightEnd());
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
    click: (event) => {
      if ((event as { _crPinHit?: boolean })._crPinHit) return;
      onClear?.();
    },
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
  const gestureEndTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    let disposed = false;
    let gesturing = false;
    const currentRegion = (): MapRegionView | null => {
      try {
        const container = map.getContainer();
        if (!container?.isConnected) return null;
        const center = map.getCenter();
        const bounds = map.getBounds();
        return sanitizeMapRegion(
          clampMapRegion({
            latitude: center.lat,
            longitude: center.lng,
            latitudeDelta: bounds.getNorth() - bounds.getSouth(),
            longitudeDelta: bounds.getEast() - bounds.getWest(),
          }),
        );
      } catch {
        return null;
      }
    };
    const reportView = () => {
      if (disposed || !onViewChange) return;
      const next = currentRegion();
      if (!next) return;
      if (lastReported.current && mapRegionsEqual(lastReported.current, next)) return;
      lastReported.current = next;
      onViewChange(next);
    };
    const finishGesture = () => {
      if (disposed) return;
      if (wheelZoomActive()) {
        scheduleGestureEnd();
        return;
      }
      if (gesturing) {
        gesturing = false;
        onGestureStateChange?.(false);
      }
      reportView();
    };
    const scheduleGestureEnd = () => {
      if (gestureEndTimer.current) clearTimeout(gestureEndTimer.current);
      gestureEndTimer.current = setTimeout(() => {
        gestureEndTimer.current = null;
        finishGesture();
      }, 300);
    };
    const start = () => {
      if (disposed) return;
      if (gestureEndTimer.current) {
        clearTimeout(gestureEndTimer.current);
        gestureEndTimer.current = null;
      }
      if (!gesturing) {
        gesturing = true;
        onGestureStateChange?.(true);
      }
    };
    const onSettled = () => {
      if (disposed) return;
      if (mapFlightActive() || wheelZoomActive() || gesturing) {
        scheduleGestureEnd();
        return;
      }
      reportView();
    };
    map.on("movestart", start);
    map.on("zoomstart", start);
    // zoom/move would rebuild the React polygons and cancel Leaflet's CSS
    // zoom transform, so the heat appeared to sit still until the gesture ended.
    map.on("zoomend", onSettled);
    map.on("moveend", onSettled);
    return () => {
      disposed = true;
      if (gestureEndTimer.current) clearTimeout(gestureEndTimer.current);
      map.off("movestart", start);
      map.off("zoomstart", start);
      map.off("zoomend", onSettled);
      map.off("moveend", onSettled);
    };
  }, [map, onViewChange, onGestureStateChange]);
  return null;
}

function JapanFrameLock() {
  const map = useMap();
  const placed = useRef(false);
  useEffect(() => {
    const host = map.getContainer() as HTMLElement & { __crMap?: L.Map };
    host.__crMap = map;
    (window as Window & { __CR_LEAFLET?: L.Map }).__CR_LEAFLET = map;
    const apply = () => {
      map.invalidateSize({ animate: false });
      const size = map.getSize();
      if (size.x < 2 || size.y < 2) return;
      const zoom = japanFillZoom(size.x, size.y);
      const center = japanFitCenter();
      map.setMinZoom(zoom);
      map.setMaxBounds(japanFrameBounds(size.x, size.y));
      map.options.maxBoundsViscosity = 1;
      if (!placed.current) {
        map.setView([center.latitude, center.longitude], zoom, { animate: false });
        placed.current = true;
      } else if (map.getZoom() < zoom) {
        map.setZoom(zoom, { animate: false });
      }
    };
    apply();
    map.on("resize", apply);
    return () => {
      map.off("resize", apply);
    };
  }, [map]);
  return null;
}

function ZoomController({ zoomCommand }: { zoomCommand?: ReportMapProps["zoomCommand"] }) {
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
  heatCells,
}: {
  layer: "macro" | "prefecture" | "municipality" | "pins";
  locale: string;
  heatCells: HeatCellView[];
}) {
  const map = useMap();
  const [labels, setLabels] = useState<AreaLabel[]>([]);
  const counts = useMemo(() => countsByAreaId(heatCells), [heatCells]);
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
          counts,
        ),
      );
    };
    update();
    // `zoom` fires on every pinch frame. Repositioning markers then cancels
    // the transform that is carrying them with the tiles.
    map.on("moveend", update);
    map.on("zoomend", update);
    map.on("resize", update);
    const unsubMuni = subscribeMunicipalityBoundaries(update);
    const unsubPref = subscribePrefectureBoundaries(update);
    // The first camera fly can finish before this listener exists. Poll until
    // the map has a real size so names are on screen without a touch.
    const poll = setInterval(update, 300);
    const stopPoll = setTimeout(() => clearInterval(poll), 5000);
    return () => {
      if (timer) clearTimeout(timer);
      clearInterval(poll);
      clearTimeout(stopPoll);
      unsubMuni();
      unsubPref();
      map.off("moveend", update);
      map.off("zoomend", update);
      map.off("resize", update);
    };
  }, [map, layer, locale, counts]);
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

/** Web map — administrative-region heat polygons; color-coded pins when zoomed in. */
export default function LeafletReportMap({
  view,
  lodView,
  recenterView,
  focusTarget,
  markers,
  heatCells = [],
  heatFillReveal = 1,
  heatTier,
  heatCrossfade = null,
  showPins,
  showStreetTiles: showStreetTilesProp,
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
  const handleHostLayout = useCallback(
    (e: { nativeEvent: { layout: { width: number; height: number } } }) => {
      const { width, height } = e.nativeEvent.layout;
      if (width > 0 && height > 0) setMapMounted(true);
    },
    [],
  );
  /** Native map uses `initialRegion` + gestures; web must not pin center/zoom to {@link recenterView} (scope camera). */
  const displayView = useMemo(() => sanitizeMapRegion(clampMapRegion(view)), [view]);
  const zoom = zoomForDelta(displayView.longitudeDelta);
  const pinZoom = leafletZoomFromView(displayView.longitudeDelta);
  const showStreetTiles = showStreetTilesProp ?? false;

  const clusteredItems = useMemo(
    () => (showPins ? clusterMarkers(markers, displayView, { cluster: !showStreetTiles }) : []),
    [showPins, markers, displayView, showStreetTiles],
  );
  const instantStreetSwap = Boolean(focusTarget?.instant);
  const [mountStreet, setMountStreet] = useState(showStreetTiles);
  const heatPaintLayer = useMemo(
    () => heatTier ?? resolveHeatDisplayLayer(false, heatCells),
    [heatTier, heatCells],
  );
  const heatDisplayLayer = showStreetTiles ? "pins" : heatPaintLayer;
  useEffect(() => {
    const debug = window as Window & {
      __CR_HEAT?: {
        layer: string;
        cellLayers: string[];
        count: number;
        pending: number;
        sampleColor: string | null;
        reveal: number;
      };
    };
    debug.__CR_HEAT = {
      layer: heatDisplayLayer,
      cellLayers: [...new Set(heatCells.map((cell) => cell.layer))],
      count: heatCells.length,
      pending: heatCells.filter((cell) => cell.count < 0).length,
      sampleColor: heatCells[0]?.color ?? null,
      reveal: heatFillReveal,
    };
  }, [heatDisplayLayer, heatCells, heatFillReveal]);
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
    void loadMunicipalitiesForPrefectures(municipalityPrefecturesNeeded(lodView ?? view));
  }, [lodView, view, heatDisplayLayer, showPins]);
  const borderLodView = lodView ?? view;
  const landAndHeatLod = geometryLodForHeatLayer(heatPaintLayer);
  // Leaflet re-simplifies paths when smoothFactor > 0, so coasts jump on every zoom frame.
  const pathSmoothFactor = 0;

  const heatPolygonParts = useMemo(
    () => buildHeatPolygonParts(heatCells, landAndHeatLod),
    [heatCells, landAndHeatLod, muniGen],
  );
  const outgoingHeatLod = heatCrossfade
    ? geometryLodForHeatLayer(heatCrossfade.fromLayer)
    : landAndHeatLod;
  const outgoingHeatPolygonParts = useMemo(
    () => (heatCrossfade ? buildHeatPolygonParts(heatCrossfade.fromCells, outgoingHeatLod) : []),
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
  useEffect(() => {
    publishJapanBackdropHeat(heatPolygonParts);
    mapRef.current?.fire("cr-heat-style");
  }, [
    heatCells,
    heatFillReveal,
    heatFillWeights.incoming,
    heatFillWeights.outgoing,
    heatPolygonParts,
  ]);

  return (
    <View style={styles.host} onLayout={handleHostLayout}>
      {mapMounted ? (
        <MapContainer
          ref={mapRef}
          center={[displayView.latitude, displayView.longitude]}
          zoom={zoom}
          minZoom={2}
          maxZoom={STREET_TILE_MAX_ZOOM}
          zoomSnap={0}
          bounceAtZoomLimits={false}
          zoomDelta={1}
          wheelPxPerZoomLevel={110}
          scrollWheelZoom
          touchZoom
          doubleClickZoom="center"
          dragging
          style={{ height: "100%", width: "100%", backgroundColor: "#0b1220" }}
          attributionControl
          zoomControl={false}
          maxBoundsViscosity={1}
          fadeAnimation={false}
          zoomAnimation={false}
          whenReady={() => {
            if (mapRef.current) ensureStreetHeatPanes(mapRef.current);
            mapRef.current?.invalidateSize({ animate: false });
            (window as Window & { __CR_LEAFLET_MAP?: L.Map | null }).__CR_LEAFLET_MAP =
              mapRef.current;
          }}
        >
          <StreetHeatFade
            street={showStreetTiles}
            instant={instantStreetSwap}
            instantKey={focusTarget?.key}
            onMountStreet={setMountStreet}
          />
          <JapanLandFill />
          <TileLayer url={DARK_TILE_URL} {...DARK_TILE_LEAFLET_OPTIONS} />
          {mountStreet ? (
            <TileLayer url={STREET_TILE_URL} {...STREET_TILE_LEAFLET_OPTIONS} />
          ) : null}
          <StreetTileWarm enabled={mountStreet} />
          <MapDebugBind />
          <JapanFrameLock />
          <MapInvalidateOnResize />
          <WebMapWheelZoom />
          <ZoomController zoomCommand={zoomCommand} />
          <FocusController focusTarget={focusTarget} />
          <MapClickClear onClear={() => onSelectMarker?.(null)} />
          <AreaNameLabels layer={heatDisplayLayer} locale={locale} heatCells={heatCells} />
          <ViewReporter onViewChange={onViewChange} onGestureStateChange={onGestureStateChange} />
          {userLocation ? (
            <CircleMarker
              center={[userLocation.latitude, userLocation.longitude]}
              radius={USER_DOT_RADIUS}
              pathOptions={{
                color: "#ffffff",
                weight: 1.5,
                fillColor: "#0ea5e9",
                fillOpacity: 1,
              }}
              interactive={false}
            />
          ) : null}
          {heatFillWeights.outgoing > 0.02 &&
            outgoingHeatPolygonParts.flatMap((entry) => {
              const isLit = entry.cell.count > 0;
              const stroke = heatPolygonStroke(entry.cell, view, isLit, heatCrossfade!.fromLayer);
              const fill = heatCellFillColor(entry.cell, isLit, heatFillWeights.outgoing);
              const fillOpacity = heatOverlayOpacity(
                entry.cell.count,
                heatFillWeights.outgoing * heatFillReveal,
              );
              return entry.rings.map((ring, ringIndex) => (
                <Polygon
                  key={`out-${entry.cell.id}-${entry.partId}-${ringIndex}`}
                  pane="cr-heat"
                  positions={ring.map((p) => [p.latitude, p.longitude] as [number, number])}
                  pathOptions={
                    {
                      pane: "cr-heat",
                      color: stroke.color,
                      fillColor: fill,
                      fillOpacity,
                      opacity: fillOpacity > 0 ? 1 : 0.35,
                      weight: stroke.width,
                      dashArray: stroke.dashArray,
                      fillRule: "nonzero",
                      smoothFactor: pathSmoothFactor,
                      lineJoin: "round",
                      lineCap: stroke.dashArray ? "butt" : "round",
                    } as L.PathOptions
                  }
                  interactive={false}
                />
              ));
            })}
          {heatPolygonParts.flatMap((entry) => {
            const isLit = entry.cell.count > 0;
            const stroke = heatPolygonStroke(entry.cell, view, isLit, heatPaintLayer);
            const fill = heatCellFillColor(entry.cell, isLit, heatFillWeights.incoming);
            const fillOpacity = heatOverlayOpacity(
              entry.cell.count,
              heatFillWeights.incoming * heatFillReveal,
            );
            return entry.rings.map((ring, ringIndex) => (
              <Polygon
                key={`in-${entry.cell.id}-${entry.partId}-${ringIndex}`}
                pane="cr-heat"
                positions={ring.map((p) => [p.latitude, p.longitude] as [number, number])}
                pathOptions={
                  {
                    pane: "cr-heat",
                    color: stroke.color,
                    fillColor: fill,
                    fillOpacity,
                    opacity: fillOpacity > 0 ? 1 : 0.45,
                    weight: stroke.width,
                    dashArray: stroke.dashArray,
                    fillRule: "nonzero",
                    smoothFactor: pathSmoothFactor,
                    lineJoin: "round",
                    lineCap: stroke.dashArray ? "butt" : "round",
                  } as L.PathOptions
                }
                interactive={Boolean(
                  !showStreetTiles &&
                  onSelectCell &&
                  heatFillWeights.incoming > 0.35 &&
                  entry.cell.count >= 0,
                )}
                eventHandlers={
                  !showStreetTiles && onSelectCell && heatFillWeights.incoming > 0.35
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
          {!showStreetTiles &&
            heatFillWeights.incoming > 0.5 &&
            labelBadges.map(({ cell, coordinate }) => (
              <Marker
                key={`${cell.id}-badge`}
                position={[coordinate.latitude, coordinate.longitude]}
                icon={badgeIcon(cell.count, cell.color)}
                eventHandlers={onSelectCell ? { click: () => onSelectCell(cell) } : undefined}
              />
            ))}
          {showPins &&
            clusteredItems.map((item) => {
              if (item.kind === "cluster") {
                return (
                  <CircleMarker
                    key={item.id}
                    pane="markerPane"
                    center={[item.latitude, item.longitude]}
                    radius={clusterDotRadius(item.count, pinZoom)}
                    pathOptions={{
                      className: "cr-cluster-dot",
                      stroke: false,
                      weight: 0,
                      fillColor: CLUSTER_DOT_COLOR,
                      fillOpacity: PIN_DOT_FILL_OPACITY,
                    }}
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
              if (showStreetTiles) {
                return (
                  <Marker
                    key={m.id}
                    pane="markerPane"
                    position={[m.latitude, m.longitude]}
                    icon={issueDivIcon(m.issueType, m.color, selected)}
                    zIndexOffset={selected ? 600 : 400}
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
              }
              return (
                <CircleMarker
                  key={m.id}
                  pane="markerPane"
                  center={[m.latitude, m.longitude]}
                  radius={selected ? selectedPinDotRadius(pinZoom) : pinDotRadiusForZoom(pinZoom)}
                  pathOptions={{
                    className: "cr-cluster-dot",
                    stroke: false,
                    weight: 0,
                    fillColor: overlayDotFillColor(false, m.color),
                    fillOpacity: overlayDotFillOpacity(false, selected),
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
    backgroundColor: "#0b1220",
    overflow: "hidden",
  },
  revealCover: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "#0b1220",
    zIndex: 500,
  },
});
