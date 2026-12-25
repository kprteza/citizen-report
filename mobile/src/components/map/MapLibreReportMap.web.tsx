import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import maplibregl, { type GeoJSONSource, type Map as MapLibreMap, type MapMouseEvent } from "maplibre-gl";
import { isNationalView } from "../../../../packages/map/src/lock";
import { buildHeatPolygonParts } from "./heatMapPolygons";
import { clusterDotRadius, clusterMarkers, leafletZoomFromView, pinDotRadiusForZoom } from "../../domain/mapClustering";
import { clampMapRegion, sanitizeMapRegion } from "./japanMapLimits";
import {
  MAP_MAX_ZOOM,
  MAP_SEA_COLOR,
  MAPLIBRE_HOST_CSS,
  MAPLIBRE_LAYER_IDS,
  bootMacroFillById,
  japanBootPreviewCss,
  japanBootSvgMarkup,
  MAPLIBRE_SOURCE_IDS,
  STREET_CROSSFADE_MS,
  STREET_TILE_MAX_ZOOM,
  areaLabelsForView,
  buildCitizenMapStyle,
  cameraFromView,
  countsByAreaId,
  dotsToGeoJSON,
  heatPartsToGeoJSON,
  iconsToGeoJSON,
  ISSUE_ICON_SIZE,
  ISSUE_ICON_SIZE_SELECTED,
  ISSUE_ICON_TYPES,
  issueIconColor,
  issueIconImageId,
  issueIconSvg,
  japanLandGeoJSON,
  japanLngLatMaxBounds,
  labelsToGeoJSON,
  municipalityDotsFromHeat,
  loadMunicipalitiesForPrefectures,
  loadPrefectureBoundaries,
  minZoomForSize,
  municipalityPrefecturesNeeded,
  nationalCamera,
  streetHeatPaintOps,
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
import {
  geometryLodForHeatLayer,
  resolveHeatDisplayLayer,
} from "./mapBorderRender";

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
    japanBootPreviewCss() +
    ".cr-maplibre-host{touch-action:none;overscroll-behavior:none;}";
  document.head.appendChild(style);
}

function geoSource(map: MapLibreMap, id: string): GeoJSONSource | null {
  const source = map.getSource(id);
  return source && source.type === "geojson" ? (source as GeoJSONSource) : null;
}

function applyStreetFade(map: MapLibreMap, street: boolean, instant: boolean) {
  const duration = instant ? 0 : STREET_CROSSFADE_MS;
  for (const op of streetHeatPaintOps(street)) {
    if (!map.getLayer(op.layer)) continue;
    const transitionProp = `${op.property}-transition`;
    try {
      map.setPaintProperty(op.layer, transitionProp, { duration, delay: 0 });
    } catch {
      // Some paint props do not accept a transition pair.
    }
    map.setPaintProperty(op.layer, op.property, op.value);
  }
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
  const [mapRevealed, setMapRevealed] = useState(false);
  const [bootGone, setBootGone] = useState(false);
  const showStreetTiles = showStreetTilesProp ?? false;
  const streetRef = useRef(showStreetTiles);
  streetRef.current = showStreetTiles;
  const lastFocusKey = useRef<number | null>(null);
  const lastZoomKey = useRef<number | null>(null);
  const lastStreet = useRef<boolean | null>(null);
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
  const pinZoom = leafletZoomFromView(displayView.longitudeDelta);
  const clusteredItems = useMemo(
    () => (showPins ? clusterMarkers(markers, displayView, { cluster: !showStreetTiles }) : []),
    [showPins, markers, displayView, showStreetTiles],
  );
  const heatPaintLayer = useMemo(
    () => heatTier ?? resolveHeatDisplayLayer(false, heatCells),
    [heatTier, heatCells],
  );
  const heatDisplayLayer = showStreetTiles ? "pins" : heatPaintLayer;
  const landAndHeatLod = geometryLodForHeatLayer(heatPaintLayer);
  const [muniGen, setMuniGen] = useState(0);

  useEffect(ensureMapLibreCss, []);
  useEffect(() => {
    const unsubMuni = subscribeMunicipalityBoundaries(() => setMuniGen((n) => n + 1));
    const unsubPref = subscribePrefectureBoundaries(() => setMuniGen((n) => n + 1));
    const idle = setTimeout(() => {
      void loadPrefectureBoundaries();
    }, 0);
    return () => {
      clearTimeout(idle);
      unsubMuni();
      unsubPref();
    };
  }, []);
  useEffect(() => {
    if (heatDisplayLayer !== "municipality" && !showPins) return;
    void loadMunicipalitiesForPrefectures(municipalityPrefecturesNeeded(lodView ?? view));
  }, [lodView, view, heatDisplayLayer, showPins]);

  const heatFc = useMemo(() => {
    const parts = buildHeatPolygonParts(heatCells, landAndHeatLod);
    return heatPartsToGeoJSON(parts, heatFillReveal);
  }, [heatCells, landAndHeatLod, heatFillReveal, muniGen]);

  const dotsFc = useMemo(() => {
    if (!showPins || showStreetTiles) return dotsToGeoJSON([]);
    const heatDots = municipalityDotsFromHeat(heatCells, pinZoom);
    if (heatDots.length) return dotsToGeoJSON(heatDots);
    const dots = clusteredItems.map((item) => {
      if (item.kind === "cluster") {
        return {
          id: item.id,
          latitude: item.latitude,
          longitude: item.longitude,
          radius: clusterDotRadius(item.count, pinZoom),
          kind: "cluster" as const,
          expansionLatitude: item.expansionView.latitude,
          expansionLongitude: item.expansionView.longitude,
          expansionLatitudeDelta: item.expansionView.latitudeDelta,
          expansionLongitudeDelta: item.expansionView.longitudeDelta,
        };
      }
      return {
        id: item.marker.id,
        latitude: item.marker.latitude,
        longitude: item.marker.longitude,
        radius: pinDotRadiusForZoom(pinZoom),
        kind: "pin" as const,
        expansionLatitude: item.marker.latitude,
        expansionLongitude: item.marker.longitude,
      };
    });
    return dotsToGeoJSON(dots);
  }, [clusteredItems, pinZoom, showPins, showStreetTiles, heatCells]);

  const iconsFc = useMemo(() => {
    if (!showStreetTiles) return iconsToGeoJSON([]);
    const icons = clusteredItems
      .filter((item): item is Extract<typeof item, { kind: "pin" }> => item.kind === "pin")
      .map((item) => ({
        id: item.marker.id,
        latitude: item.marker.latitude,
        longitude: item.marker.longitude,
        icon: issueIconImageId(item.marker.issueType, item.marker.id === selectedMarkerId),
        selected: item.marker.id === selectedMarkerId,
      }));
    return iconsToGeoJSON(icons);
  }, [clusteredItems, selectedMarkerId, showStreetTiles]);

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
        maxBounds: japanLngLatMaxBounds(),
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

    let styleReady = false;
    const onStyleReady = () => {
      if (styleReady) return;
      styleReady = true;
      geoSource(map, MAPLIBRE_SOURCE_IDS.japanLand)?.setData(japanLandGeoJSON() as never);
      applyStreetFade(map, streetRef.current, true);
      setMapReady(true);
      map.once("idle", () => setMapRevealed(true));
      window.setTimeout(() => setMapRevealed(true), 2400);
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
      if (streetRef.current) prefetchStreetTiles(map);
    });

    let lastMinZoom = minZoomForSize(width, height);
    const onResize = () => {
      const size = map.getContainer();
      const w = Math.max(2, size.clientWidth);
      const h = Math.max(2, size.clientHeight);
      const cam = nationalCamera(w, h);
      const atOldMin = map.getZoom() <= lastMinZoom + 0.08;
      map.setMinZoom(cam.zoom);
      if (atOldMin && Math.abs(cam.zoom - lastMinZoom) > 0.02) {
        map.jumpTo({ center: cam.center, zoom: cam.zoom });
      } else if (map.getZoom() < cam.zoom) {
        map.setZoom(cam.zoom);
      }
      lastMinZoom = cam.zoom;
    };
    map.on("resize", onResize);

    const onWheel = (event: WheelEvent) => {
      if (!el.contains(event.target as Node)) return;
      markWheelZoomActivity();
      event.preventDefault();
    };
    el.addEventListener("wheel", onWheel, { passive: false });

    const onDotClick = (event: MapMouseEvent & { features?: GeoJSON.Feature[] }) => {
      event.originalEvent.stopPropagation();
      const props = event.features?.[0]?.properties as
        | {
            id?: string;
            kind?: string;
            expansionLatitude?: number;
            expansionLongitude?: number;
            expansionLatitudeDelta?: number;
            expansionLongitudeDelta?: number;
          }
        | undefined;
      if (!props?.id) return;
      if (props.kind === "cluster" && props.expansionLatitude != null) {
        onSelectClusterRef.current?.({
          latitude: Number(props.expansionLatitude),
          longitude: Number(props.expansionLongitude),
          latitudeDelta: Number(props.expansionLatitudeDelta ?? 0.0055),
          longitudeDelta: Number(props.expansionLongitudeDelta ?? 0.008),
        });
        return;
      }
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
      if (streetRef.current) return;
      event.originalEvent.stopPropagation();
      const id = String(event.features?.[0]?.properties?.id ?? event.features?.[0]?.id ?? "");
      const cell = heatCellsRef.current.find((entry) => entry.id === id);
      if (cell && cell.count >= 0) onSelectCellRef.current?.(cell);
    };
    const onMapClick = (event: MapMouseEvent) => {
      const hits = map.queryRenderedFeatures(event.point, {
        layers: [MAPLIBRE_LAYER_IDS.dots, MAPLIBRE_LAYER_IDS.icons, MAPLIBRE_LAYER_IDS.heatFill],
      });
      if (!hits.length) onSelectMarkerRef.current?.(null);
    };
    map.on("click", MAPLIBRE_LAYER_IDS.dots, onDotClick);
    map.on("click", MAPLIBRE_LAYER_IDS.icons, onIconClick);
    map.on("click", MAPLIBRE_LAYER_IDS.heatFill, onHeatClick);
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
    if (typeof document === "undefined") return;
    const by = bootMacroFillById(heatCells);
    document.querySelectorAll("#cr-boot [data-region]").forEach((el) => {
      const id = el.getAttribute("data-region");
      const color = id ? by[id] : undefined;
      if (color) el.setAttribute("fill", color);
    });
  }, [heatCells]);

  useEffect(() => {
    if (!mapRevealed) return;
    const timer = window.setTimeout(() => setBootGone(true), STREET_CROSSFADE_MS + 40);
    return () => window.clearTimeout(timer);
  }, [mapRevealed]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    geoSource(map, MAPLIBRE_SOURCE_IDS.heat)?.setData(heatFc as never);
    geoSource(map, MAPLIBRE_SOURCE_IDS.dots)?.setData(dotsFc as never);
    geoSource(map, MAPLIBRE_SOURCE_IDS.icons)?.setData(iconsFc as never);
    geoSource(map, MAPLIBRE_SOURCE_IDS.labels)?.setData(labelsFc as never);
    geoSource(map, MAPLIBRE_SOURCE_IDS.user)?.setData(userDotGeoJSON(userLocation ?? null) as never);
  }, [mapReady, heatFc, dotsFc, iconsFc, labelsFc, userLocation]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    void addIssueImages(map, markers);
  }, [mapReady, markers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const snap =
      lastStreet.current === null ||
      (Boolean(focusTarget?.instant) &&
        focusTarget?.key != null &&
        focusTarget.key !== lastStreetSnapKey.current);
    if (focusTarget?.instant && focusTarget.key != null) lastStreetSnapKey.current = focusTarget.key;
    applyStreetFade(map, showStreetTiles, snap);
    lastStreet.current = showStreetTiles;
    if (showStreetTiles) prefetchStreetTiles(map);
  }, [mapReady, showStreetTiles, focusTarget]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !focusTarget || lastFocusKey.current === focusTarget.key) return;
    lastFocusKey.current = focusTarget.key;
    const size = map.getContainer();
    const national = !focusTarget.fitCoordinates && (focusTarget.instant || isNationalFocus(focusTarget.view));
    if (national || focusTarget.instant) {
      applyStreetFade(map, false, true);
      if (national || isNationalFocus(focusTarget.view)) {
        const cam = nationalCamera(Math.max(2, size.clientWidth), Math.max(2, size.clientHeight));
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
      {!bootGone ? (
        <div
          id="cr-boot"
          className={mapRevealed ? "cr-boot-hide" : undefined}
          dangerouslySetInnerHTML={{ __html: japanBootSvgMarkup() }}
        />
      ) : null}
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
