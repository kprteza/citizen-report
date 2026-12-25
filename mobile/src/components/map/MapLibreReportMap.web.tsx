import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import maplibregl, { type GeoJSONSource, type Map as MapLibreMap, type MapMouseEvent } from "maplibre-gl";
import { isNationalView } from "../../../../packages/map/src/lock";
import { clampMapRegion, sanitizeMapRegion } from "./japanMapLimits";
import {
  MAP_MAX_ZOOM,
  MAP_SEA_COLOR,
  MAPLIBRE_HOST_CSS,
  MAPLIBRE_LAYER_IDS,
  MAPLIBRE_SOURCE_IDS,
  STREET_CROSSFADE_MS,
  STREET_TILE_MAX_ZOOM,
  areaLabelsForView,
  buildCitizenMapStyle,
  cameraFromView,
  countsByAreaId,
  dotsToGeoJSON,
  heatCountApplyPlan,
  heatCountFillExpression,
  heatCountStateMap,
  heatCountsAreReady,
  heatFillLayerForSource,
  heatLayerMeshGeoJSON,
  iconsToGeoJSON,
  loadAllMunicipalityBoundaries,
  reportDotsFromMarkers,
  ISSUE_ICON_SIZE,
  ISSUE_ICON_SIZE_SELECTED,
  ISSUE_ICON_TYPES,
  issueIconColor,
  issueIconImageId,
  issueIconSvg,
  japanLandGeoJSON,
  japanLngLatMaxBoundsForSize,
  labelsToGeoJSON,
  liveHeatSheet,
  sameMapLibreZoom,
  loadPrefectureBoundaries,
  minZoomForSize,
  nationalCamera,
  sheetPaintOps,
  streetTilesAroundView,
  subscribeMunicipalityBoundaries,
  subscribePrefectureBoundaries,
  userDotGeoJSON,
} from "../../../../packages/map/src/index";
import {
  MAP_FLY_DURATION_SEC,
  mapFlightActive,
  markMapFlightEnd,
  markMapFlightStart,
  markWheelZoomActivity,
  wheelZoomActive,
} from "./mapCamera.web";
import { type MapRegionView, type ReportMapProps } from "./types";
import { resolveHeatDisplayLayer } from "./mapBorderRender";

type HeatHostMap = MapLibreMap & { __crMuniReady?: boolean };

const HEAT_FILL_LAYERS = new Set<string>([
  MAPLIBRE_LAYER_IDS.heatMacro,
  MAPLIBRE_LAYER_IDS.heatPrefecture,
  MAPLIBRE_LAYER_IDS.heatFill,
]);

type CrWindow = Window & {
  __CR_MAPLIBRE_MAP?: MapLibreMap;
  __CR_LEAFLET_MAP?: { getZoom(): number; getBounds(): unknown; getContainer(): HTMLElement };
  __CR_HEAT?: {
    layer: string;
    cellLayers: string[];
    count: number;
    pending: number;
    sampleColor: string | null;
    reveal: number;
  };
};

function ensureMapLibreCss() {
  if (typeof document === "undefined") return;
  if (document.getElementById("maplibre-host-css")) return;
  const style = document.createElement("style");
  style.id = "maplibre-host-css";
  style.textContent =
    "html,body,#root{width:100%;height:100%;}" +
    MAPLIBRE_HOST_CSS +
    ".cr-maplibre-host{touch-action:none;overscroll-behavior:none;}";
  document.head.appendChild(style);
}

function geoSource(map: MapLibreMap, id: string): GeoJSONSource | null {
  const source = map.getSource(id);
  return source && source.type === "geojson" ? (source as GeoJSONSource) : null;
}

const lastSheetKey = new WeakMap<MapLibreMap, string>();
const lastLiveZoom = new WeakMap<MapLibreMap, number>();

function applySheetPaint(
  map: MapLibreMap,
  heat: "macro" | "prefecture" | "municipality",
  street: boolean,
  instant: boolean,
) {
  const prev = lastSheetKey.get(map) ?? "";
  const leavingStreet = prev.endsWith(":1") && !street;
  lastSheetKey.set(map, `${heat}:${street ? 1 : 0}`);
  const duration = instant ? 0 : STREET_CROSSFADE_MS;
  for (const op of sheetPaintOps(heat, street)) {
    if (!map.getLayer(op.layer)) continue;
    const delay =
      leavingStreet && !instant && HEAT_FILL_LAYERS.has(op.layer) && op.property === "fill-opacity"
        ? STREET_CROSSFADE_MS
        : 0;
    const transitionProp = `${op.property}-transition`;
    try {
      map.setPaintProperty(op.layer, transitionProp, { duration, delay });
    } catch {
      // Some paint props do not accept a transition pair.
    }
    try {
      map.setPaintProperty(op.layer, op.property, op.value);
    } catch {
      // Layer can unmount between getLayer and paint.
    }
  }
}

function applyLiveSheet(map: MapLibreMap, instant: boolean) {
  const view = currentRegion(map);
  if (!view) return;
  const zoom = map.getZoom();
  const prevZoom = lastLiveZoom.get(map);
  if (!instant && prevZoom != null && sameMapLibreZoom(zoom, prevZoom)) return;
  const sheet = liveHeatSheet(view);
  const heat =
    sheet.heat === "municipality" && !(map as HeatHostMap).__crMuniReady
      ? "prefecture"
      : sheet.heat;
  const key = `${heat}:${sheet.street ? 1 : 0}`;
  lastLiveZoom.set(map, zoom);
  if (!instant && lastSheetKey.get(map) === key) return;
  applySheetPaint(map, heat, sheet.street, instant);
}

const queuedHeatCounts = new WeakMap<
  MapLibreMap,
  Record<string, { counts: Record<string, number>; ready: boolean }>
>();
const heatMeshUploaded = new WeakMap<
  MapLibreMap,
  { macro?: boolean; prefecture?: boolean; municipality?: boolean }
>();

function meshFlagForSource(sourceId: string): "macro" | "prefecture" | "municipality" | undefined {
  if (sourceId === MAPLIBRE_SOURCE_IDS.heatMacro) return "macro";
  if (sourceId === MAPLIBRE_SOURCE_IDS.heatPrefecture) return "prefecture";
  if (sourceId === MAPLIBRE_SOURCE_IDS.heat) return "municipality";
  return undefined;
}

function flushHeatCounts(map: MapLibreMap, sourceId: string) {
  const layer = meshFlagForSource(sourceId);
  const flags = heatMeshUploaded.get(map) ?? {};
  const queued = queuedHeatCounts.get(map)?.[sourceId];
  if (!layer || !queued) return;
  const plan = heatCountApplyPlan(Boolean(flags[layer]), queued.ready);
  if (plan.stash) return;
  if (plan.clearSourceState) {
    try {
      map.removeFeatureState({ source: sourceId });
    } catch {
      /* source empty */
    }
  }
  for (const [id, count] of Object.entries(queued.counts)) {
    try {
      map.setFeatureState({ source: sourceId, id }, { count });
    } catch {
      /* feature not in mesh yet */
    }
  }
  if (plan.paintLoaded) {
    const fillLayer = heatFillLayerForSource(sourceId);
    if (fillLayer) {
      try {
        map.setPaintProperty(fillLayer, "fill-color", heatCountFillExpression(true) as never);
      } catch {
        /* layer not ready */
      }
    }
  }
}

function ensureHeatMeshes(map: MapLibreMap): boolean {
  const flags = heatMeshUploaded.get(map) ?? {};
  const uploaded: string[] = [];
  if (!flags.macro) {
    const fc = heatLayerMeshGeoJSON("macro");
    if (fc.features.length) {
      geoSource(map, MAPLIBRE_SOURCE_IDS.heatMacro)?.setData(fc as never);
      flags.macro = true;
      uploaded.push(MAPLIBRE_SOURCE_IDS.heatMacro);
    }
  }
  if (!flags.prefecture) {
    const fc = heatLayerMeshGeoJSON("prefecture");
    if (fc.features.length >= 40) {
      geoSource(map, MAPLIBRE_SOURCE_IDS.heatPrefecture)?.setData(fc as never);
      flags.prefecture = true;
      uploaded.push(MAPLIBRE_SOURCE_IDS.heatPrefecture);
    }
  }
  if (!flags.municipality) {
    const fc = heatLayerMeshGeoJSON("municipality");
    if (fc.features.length >= 1800) {
      geoSource(map, MAPLIBRE_SOURCE_IDS.heat)?.setData(fc as never);
      flags.municipality = true;
      (map as HeatHostMap).__crMuniReady = true;
      uploaded.push(MAPLIBRE_SOURCE_IDS.heat);
    }
  }
  heatMeshUploaded.set(map, flags);
  for (const sourceId of uploaded) flushHeatCounts(map, sourceId);
  return Boolean(flags.municipality);
}

function applyHeatCounts(
  map: MapLibreMap,
  sourceId: string,
  counts: Record<string, number>,
  ready: boolean,
) {
  const prev = queuedHeatCounts.get(map) ?? {};
  queuedHeatCounts.set(map, { ...prev, [sourceId]: { counts, ready } });
  flushHeatCounts(map, sourceId);
}

function rasterizeSvg(svg: string, size: number): Promise<ImageData> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("canvas"));
        return;
      }
      ctx.drawImage(img, 0, 0, size, size);
      resolve(ctx.getImageData(0, 0, size, size));
    };
    img.onerror = () => reject(new Error("svg"));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

async function addIssueImages(map: MapLibreMap, markers: ReportMapProps["markers"]) {
  const types = new Set<string>(ISSUE_ICON_TYPES);
  for (const marker of markers) types.add(marker.issueType);
  for (const type of types) {
    const color = issueIconColor(type, markers.find((m) => m.issueType === type)?.color);
    for (const selected of [false, true]) {
      const id = issueIconImageId(type, selected);
      if (map.hasImage(id)) continue;
      const size = selected ? ISSUE_ICON_SIZE_SELECTED : ISSUE_ICON_SIZE;
      try {
        const image = await rasterizeSvg(issueIconSvg(type, color, size, selected), size);
        if (!map.hasImage(id)) map.addImage(id, image, { pixelRatio: 1 });
      } catch {
        // Icons stay hidden if rasterization fails; dots still work.
      }
    }
  }
}

function currentRegion(map: MapLibreMap): MapRegionView | null {
  try {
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
}

function prefetchStreetTiles(map: MapLibreMap) {
  const source = map.getSource(MAPLIBRE_SOURCE_IDS.openmaptiles) as
    | { tiles?: string[] }
    | undefined;
  const template = source?.tiles?.[0];
  if (!template) return;
  const bounds = map.getBounds();
  const center = map.getCenter();
  const view = {
    latitude: center.lat,
    longitude: center.lng,
    latitudeDelta: Math.abs(bounds.getNorth() - bounds.getSouth()) * 2,
    longitudeDelta: Math.abs(bounds.getEast() - bounds.getWest()) * 2,
  };
  const zoom = Math.min(14, Math.max(0, Math.round(map.getZoom())));
  for (const coord of streetTilesAroundView(view, 0, zoom)) {
    const url = template
      .replace("{z}", String(coord.z))
      .replace("{x}", String(coord.x))
      .replace("{y}", String(coord.y));
    void fetch(url, { mode: "cors" }).catch(() => undefined);
  }
}

function isNationalFocus(view: MapRegionView): boolean {
  return isNationalView(view);
}

function bindDebug(map: MapLibreMap) {
  const w = window as CrWindow;
  w.__CR_MAPLIBRE_MAP = map;
  w.__CR_LEAFLET_MAP = {
    getZoom: () => map.getZoom(),
    getBounds: () => map.getBounds(),
    getContainer: () => map.getContainer(),
  };
}

type MapLibreHostProps = ReportMapProps & { onEngineFallback?: () => void };

export default function MapLibreReportMap({
  view,
  lodView,
  focusTarget,
  markers,
  heatCells = [],
  heatBank,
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
  zoomCommand,
  userLocation,
  locale = "en",
  onEngineFallback,
}: MapLibreHostProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const showStreetTiles = showStreetTilesProp ?? false;
  const lastFocusKey = useRef<number | null>(null);
  const lastZoomKey = useRef<number | null>(null);
  const lastStreetSnapKey = useRef<number | null>(null);
  const heatCellsRef = useRef(heatCells);
  heatCellsRef.current = heatCells;
  const onSelectMarkerRef = useRef(onSelectMarker);
  onSelectMarkerRef.current = onSelectMarker;
  const onSelectCellRef = useRef(onSelectCell);
  onSelectCellRef.current = onSelectCell;
  const onSelectClusterRef = useRef(onSelectCluster);
  onSelectClusterRef.current = onSelectCluster;
  const onViewChangeRef = useRef(onViewChange);
  onViewChangeRef.current = onViewChange;
  const onGestureRef = useRef(onGestureStateChange);
  onGestureRef.current = onGestureStateChange;

  const displayView = useMemo(() => sanitizeMapRegion(clampMapRegion(view)), [view]);
  const heatPaintLayer = useMemo(
    () => heatTier ?? resolveHeatDisplayLayer(false, heatCells),
    [heatTier, heatCells],
  );
  const heatDisplayLayer = showStreetTiles ? "pins" : heatPaintLayer;
  const [muniGen, setMuniGen] = useState(0);

  useEffect(ensureMapLibreCss, []);
  useEffect(() => {
    const unsubMuni = subscribeMunicipalityBoundaries(() => setMuniGen((n) => n + 1));
    const unsubPref = subscribePrefectureBoundaries(() => setMuniGen((n) => n + 1));
    return () => {
      unsubMuni();
      unsubPref();
    };
  }, []);
  useEffect(() => {
    if (!mapReady) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      void loadPrefectureBoundaries().then(() => {
        if (!cancelled) void loadAllMunicipalityBoundaries();
      });
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [mapReady]);
  const heatBankCells = useMemo(() => {
    if (heatBank) return heatBank;
    return {
      macro: heatCells.filter((cell) => cell.layer === "macro"),
      prefecture: heatCells.filter((cell) => cell.layer === "prefecture"),
      municipality: heatCells.filter((cell) => cell.layer === "municipality"),
    };
  }, [heatBank, heatCells]);
  const heatBankRef = useRef(heatBankCells);
  heatBankRef.current = heatBankCells;

  const dotsFc = useMemo(() => {
    if (!showPins) return dotsToGeoJSON([]);
    return reportDotsFromMarkers(markers);
  }, [markers, showPins]);

  const iconsFc = useMemo(() => {
    if (!showPins) return iconsToGeoJSON([]);
    return iconsToGeoJSON(
      markers.map((marker) => ({
        id: marker.id,
        latitude: marker.latitude,
        longitude: marker.longitude,
        icon: issueIconImageId(marker.issueType, marker.id === selectedMarkerId),
        selected: marker.id === selectedMarkerId,
      })),
    );
  }, [markers, selectedMarkerId, showPins]);

  const labelsFc = useMemo(() => {
    const size = mapRef.current?.getContainer();
    const width = size?.clientWidth ?? 412;
    const height = size?.clientHeight ?? 822;
    return labelsToGeoJSON(
      areaLabelsForView(
        displayView,
        heatDisplayLayer,
        locale,
        width,
        height,
        countsByAreaId(heatCells),
      ),
    );
  }, [displayView, heatDisplayLayer, locale, heatCells, muniGen, mapReady]);

  useEffect(() => {
    const debug = window as CrWindow;
    debug.__CR_HEAT = {
      layer: heatDisplayLayer,
      cellLayers: [...new Set(heatCells.map((cell) => cell.layer))],
      count: heatCells.length,
      pending: heatCells.filter((cell) => cell.count < 0).length,
      sampleColor: heatCells[0]?.color ?? null,
      reveal: heatFillReveal,
    };
  }, [heatDisplayLayer, heatCells, heatFillReveal]);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;
    const width = Math.max(2, el.clientWidth);
    const height = Math.max(2, el.clientHeight);
    const national = nationalCamera(width, height);
    let map: MapLibreMap;
    try {
      map = new maplibregl.Map({
        container: el,
        style: buildCitizenMapStyle() as maplibregl.StyleSpecification,
        center: national.center,
        zoom: national.zoom,
        minZoom: minZoomForSize(width, height),
        maxZoom: Math.min(MAP_MAX_ZOOM, STREET_TILE_MAX_ZOOM),
        maxBounds: japanLngLatMaxBoundsForSize(width, height),
        renderWorldCopies: false,
        attributionControl: false,
        dragRotate: false,
        touchPitch: false,
        fadeDuration: 0,
        maxTileCacheSize: 250,
        localIdeographFontFamily: "sans-serif",
        canvasContextAttributes: {
          antialias: true,
          failIfMajorPerformanceCaveat: false,
          powerPreference: "high-performance",
          preserveDrawingBuffer: true,
        },
        clickTolerance: 10,
        cooperativeGestures: false,
      });
    } catch {
      onEngineFallback?.();
      return;
    }
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    mapRef.current = map;
    bindDebug(map);

    let lastMinZoom = minZoomForSize(width, height);
    let lastW = width;
    let lastH = height;

    let styleReady = false;
    const onStyleReady = () => {
      if (styleReady) return;
      styleReady = true;
      const size = map.getContainer();
      const w = Math.max(2, size.clientWidth);
      const h = Math.max(2, size.clientHeight);
      const cam = nationalCamera(w, h);
      map.setMaxBounds(japanLngLatMaxBoundsForSize(w, h));
      map.setMinZoom(cam.zoom);
      map.jumpTo({ center: cam.center, zoom: cam.zoom });
      lastMinZoom = cam.zoom;
      lastW = w;
      lastH = h;
      geoSource(map, MAPLIBRE_SOURCE_IDS.japanLand)?.setData(japanLandGeoJSON() as never);
      ensureHeatMeshes(map);
      applyLiveSheet(map, true);
      setMapReady(true);
    };
    map.once("style.load", onStyleReady);
    map.once("load", onStyleReady);

    let gesturing = false;
    let gestureEndTimer: ReturnType<typeof setTimeout> | null = null;
    const reportView = () => {
      const next = currentRegion(map);
      if (next) onViewChangeRef.current?.(next);
    };
    const finishGesture = () => {
      if (wheelZoomActive()) {
        scheduleGestureEnd();
        return;
      }
      if (gesturing) {
        gesturing = false;
        onGestureRef.current?.(false);
      }
      reportView();
    };
    const scheduleGestureEnd = () => {
      if (gestureEndTimer) clearTimeout(gestureEndTimer);
      gestureEndTimer = setTimeout(() => {
        gestureEndTimer = null;
        finishGesture();
      }, 300);
    };
    const startGesture = () => {
      if (gestureEndTimer) {
        clearTimeout(gestureEndTimer);
        gestureEndTimer = null;
      }
      if (!gesturing) {
        gesturing = true;
        onGestureRef.current?.(true);
      }
    };
    const onSettled = () => {
      if (mapFlightActive() || wheelZoomActive() || gesturing) {
        scheduleGestureEnd();
        return;
      }
      reportView();
    };
    map.on("movestart", startGesture);
    map.on("zoomstart", startGesture);
    map.on("zoomend", onSettled);
    map.on("moveend", onSettled);
    map.on("moveend", () => {
      const sheet = liveHeatSheet(currentRegion(map) ?? displayView);
      if (sheet.street) prefetchStreetTiles(map);
    });
    let liveRaf = 0;
    const onZoomLive = () => {
      if (liveRaf) return;
      liveRaf = requestAnimationFrame(() => {
        liveRaf = 0;
        applyLiveSheet(map, false);
      });
    };
    map.on("zoom", onZoomLive);

    const onResize = () => {
      const size = map.getContainer();
      const w = Math.max(2, size.clientWidth);
      const h = Math.max(2, size.clientHeight);
      const cam = nationalCamera(w, h);
      const atOldMin = map.getZoom() <= lastMinZoom + 0.08;
      const sizeChanged = Math.abs(w - lastW) > 1 || Math.abs(h - lastH) > 1;
      map.setMaxBounds(japanLngLatMaxBoundsForSize(w, h));
      map.setMinZoom(cam.zoom);
      if (atOldMin && (sizeChanged || Math.abs(cam.zoom - lastMinZoom) > 0.02)) {
        map.jumpTo({ center: cam.center, zoom: cam.zoom });
      } else if (map.getZoom() < cam.zoom) {
        map.setZoom(cam.zoom);
      }
      lastMinZoom = cam.zoom;
      lastW = w;
      lastH = h;
    };
    map.on("resize", onResize);

    const onWheel = (event: WheelEvent) => {
      if (!el.contains(event.target as Node)) return;
      markWheelZoomActivity();
      event.preventDefault();
    };
    el.addEventListener("wheel", onWheel, { passive: false });

    const onDotClick = (event: MapMouseEvent & { features?: GeoJSON.Feature[] }) => {
      if (liveHeatSheet(currentRegion(map) ?? displayView).street) return;
      event.originalEvent.stopPropagation();
      const feat = event.features?.[0];
      const props = feat?.properties as
        | { id?: string; cluster?: boolean; cluster_id?: number }
        | undefined;
      if (!props) return;
      if (props.cluster) {
        const source = geoSource(map, MAPLIBRE_SOURCE_IDS.dots);
        const geom = feat?.geometry;
        const coords =
          geom && geom.type === "Point" ? (geom.coordinates as [number, number]) : null;
        if (!source || coords == null || props.cluster_id == null) return;
        void source.getClusterExpansionZoom(Number(props.cluster_id)).then((zoom) => {
          markMapFlightStart(0.45);
          map.easeTo({
            center: coords,
            zoom: Math.min(Number(zoom), MAP_MAX_ZOOM),
            duration: 450,
            essential: true,
          });
        });
        return;
      }
      if (!props.id) return;
      const marker = markersRef.current.find((m) => m.id === props.id);
      if (marker) onSelectMarkerRef.current?.(marker);
    };
    const onIconClick = (event: MapMouseEvent & { features?: GeoJSON.Feature[] }) => {
      event.originalEvent.stopPropagation();
      const id = event.features?.[0]?.properties?.id as string | undefined;
      const marker = markersRef.current.find((m) => m.id === id);
      if (marker) onSelectMarkerRef.current?.(marker);
    };
    const onHeatClick = (event: MapMouseEvent & { features?: GeoJSON.Feature[] }) => {
      const live = liveHeatSheet(currentRegion(map) ?? displayView);
      if (live.street) return;
      event.originalEvent.stopPropagation();
      const id = String(event.features?.[0]?.properties?.id ?? event.features?.[0]?.id ?? "");
      const bank = heatBankRef.current;
      const cell =
        bank.macro.find((entry) => entry.id === id) ??
        bank.prefecture.find((entry) => entry.id === id) ??
        bank.municipality.find((entry) => entry.id === id) ??
        heatCellsRef.current.find((entry) => entry.id === id);
      if (cell && cell.count >= 0) onSelectCellRef.current?.(cell);
    };
    const heatClickLayers = [
      MAPLIBRE_LAYER_IDS.heatMacro,
      MAPLIBRE_LAYER_IDS.heatPrefecture,
      MAPLIBRE_LAYER_IDS.heatFill,
    ];
    const onMapClick = (event: MapMouseEvent) => {
      const hits = map.queryRenderedFeatures(event.point, {
        layers: [MAPLIBRE_LAYER_IDS.dots, MAPLIBRE_LAYER_IDS.icons, ...heatClickLayers],
      });
      if (!hits.length) onSelectMarkerRef.current?.(null);
    };
    map.on("click", MAPLIBRE_LAYER_IDS.dots, onDotClick);
    map.on("click", MAPLIBRE_LAYER_IDS.icons, onIconClick);
    for (const layer of heatClickLayers) {
      map.on("click", layer, onHeatClick);
    }
    map.on("click", onMapClick);
    for (const layer of [MAPLIBRE_LAYER_IDS.dots, MAPLIBRE_LAYER_IDS.icons]) {
      map.on("mouseenter", layer, () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", layer, () => {
        map.getCanvas().style.cursor = "";
      });
    }

    return () => {
      el.removeEventListener("wheel", onWheel);
      if (gestureEndTimer) clearTimeout(gestureEndTimer);
      map.remove();
      mapRef.current = null;
      const w = window as CrWindow;
      if (w.__CR_MAPLIBRE_MAP === map) w.__CR_MAPLIBRE_MAP = undefined;
    };
    // Mount once; view/heat updates flow through effects on the live map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const markersRef = useRef(markers);
  markersRef.current = markers;

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const wasReady = Boolean((map as HeatHostMap).__crMuniReady);
    ensureHeatMeshes(map);
    applyLiveSheet(map, Boolean((map as HeatHostMap).__crMuniReady && !wasReady));
  }, [mapReady, muniGen]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    applyHeatCounts(
      map,
      MAPLIBRE_SOURCE_IDS.heatMacro,
      heatCountStateMap(heatBankCells.macro),
      heatCountsAreReady(heatBankCells.macro),
    );
    applyHeatCounts(
      map,
      MAPLIBRE_SOURCE_IDS.heatPrefecture,
      heatCountStateMap(heatBankCells.prefecture),
      heatCountsAreReady(heatBankCells.prefecture),
    );
    applyHeatCounts(
      map,
      MAPLIBRE_SOURCE_IDS.heat,
      heatCountStateMap(heatBankCells.municipality),
      heatCountsAreReady(heatBankCells.municipality),
    );
  }, [mapReady, heatBankCells]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    geoSource(map, MAPLIBRE_SOURCE_IDS.dots)?.setData(dotsFc as never);
    geoSource(map, MAPLIBRE_SOURCE_IDS.icons)?.setData(iconsFc as never);
    geoSource(map, MAPLIBRE_SOURCE_IDS.labels)?.setData(labelsFc as never);
    geoSource(map, MAPLIBRE_SOURCE_IDS.user)?.setData(userDotGeoJSON(userLocation ?? null) as never);
  }, [mapReady, dotsFc, iconsFc, labelsFc, userLocation]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    void addIssueImages(map, markers);
  }, [mapReady, markers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (focusTarget?.instant) {
      applyLiveSheet(map, true);
      if (focusTarget.key != null) lastStreetSnapKey.current = focusTarget.key;
    }
  }, [mapReady, focusTarget]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !focusTarget || lastFocusKey.current === focusTarget.key) return;
    lastFocusKey.current = focusTarget.key;
    const size = map.getContainer();
    const national = !focusTarget.fitCoordinates && (focusTarget.instant || isNationalFocus(focusTarget.view));
    if (national || focusTarget.instant) {
      applySheetPaint(map, "macro", false, true);
      if (national || isNationalFocus(focusTarget.view)) {
        const w = Math.max(2, size.clientWidth);
        const h = Math.max(2, size.clientHeight);
        const cam = nationalCamera(w, h);
        map.setMaxBounds(japanLngLatMaxBoundsForSize(w, h));
        map.setMinZoom(cam.zoom);
        map.jumpTo({ center: cam.center, zoom: cam.zoom });
      } else if (focusTarget.fitCoordinates && focusTarget.fitCoordinates.length >= 2) {
        const lats = focusTarget.fitCoordinates.map((c) => c.latitude);
        const lngs = focusTarget.fitCoordinates.map((c) => c.longitude);
        map.fitBounds(
          [
            [Math.min(...lngs), Math.min(...lats)],
            [Math.max(...lngs), Math.max(...lats)],
          ],
          { padding: 44, maxZoom: 12, duration: 0 },
        );
      } else {
        const cam = cameraFromView(
          focusTarget.view,
          Math.max(2, size.clientWidth),
          Math.max(2, size.clientHeight),
        );
        map.jumpTo({ center: cam.center, zoom: cam.zoom });
      }
      markMapFlightEnd();
      return;
    }
    markMapFlightStart(MAP_FLY_DURATION_SEC);
    map.once("moveend", () => markMapFlightEnd());
    if (focusTarget.fitCoordinates && focusTarget.fitCoordinates.length >= 2) {
      const lats = focusTarget.fitCoordinates.map((c) => c.latitude);
      const lngs = focusTarget.fitCoordinates.map((c) => c.longitude);
      map.fitBounds(
        [
          [Math.min(...lngs), Math.min(...lats)],
          [Math.max(...lngs), Math.max(...lats)],
        ],
        { padding: 44, maxZoom: 12, duration: MAP_FLY_DURATION_SEC * 1000 },
      );
      return;
    }
    const cam = cameraFromView(
      focusTarget.view,
      Math.max(2, size.clientWidth),
      Math.max(2, size.clientHeight),
    );
    map.flyTo({
      center: cam.center,
      zoom: Math.min(16, cam.zoom),
      duration: MAP_FLY_DURATION_SEC * 1000,
      essential: true,
    });
  }, [mapReady, focusTarget]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !zoomCommand || lastZoomKey.current === zoomCommand.key) return;
    lastZoomKey.current = zoomCommand.key;
    const next = Math.max(
      map.getMinZoom(),
      Math.min(map.getMaxZoom(), map.getZoom() + zoomCommand.delta),
    );
    markMapFlightStart(0.28);
    map.once("moveend", () => markMapFlightEnd());
    map.easeTo({ zoom: next, duration: 280, essential: true });
  }, [mapReady, zoomCommand]);

  const handleHostLayout = useCallback(() => {
    mapRef.current?.resize();
  }, []);

  return (
    <View style={styles.host} onLayout={handleHostLayout}>
      <div
        ref={containerRef}
        className="cr-maplibre-host"
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          background: MAP_SEA_COLOR,
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    ...StyleSheet.absoluteFill,
    backgroundColor: MAP_SEA_COLOR,
    overflow: "hidden",
  },
});
