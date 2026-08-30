import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, Polygon, CircleMarker, TileLayer, useMap } from "react-leaflet";
import {
  boundaryRings,
  getMunicipalityBoundary,
  getPrefectureBoundary,
} from "../../regions/boundaries";
import {
  clampMapRegion,
  JAPAN_GEO_BOUNDS,
  JAPAN_NATIONAL_VIEW,
  japanMinZoomLevel,
  mapRegionNeedsSnap,
  mapRegionsEqual,
  outsideJapanMaskRings,
  regionExceedsJapanZoomLimit,
  sanitizeMapRegion,
} from "./japanMapLimits";
import { zoomForDelta, type MapRegionView, type ReportMapProps } from "./types";
import { WEB_BASEMAP_TILES } from "./minimalMapStyle";

const LEAFLET_CSS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";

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
    style.textContent = ".leaflet-container{background:#0f172a;}";
    document.head.appendChild(style);
  }
}

function Recenter({
  recenterView,
  fitCoordinates,
  scopeKey,
}: {
  recenterView: MapRegionView;
  fitCoordinates?: { latitude: number; longitude: number }[];
  scopeKey?: string;
}) {
  const map = useMap();
  const lastKey = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (lastKey.current === scopeKey) return;
    lastKey.current = scopeKey;
    if (fitCoordinates && fitCoordinates.length >= 2) {
      const lats = fitCoordinates.map((c) => c.latitude);
      const lngs = fitCoordinates.map((c) => c.longitude);
      map.fitBounds([
        [Math.min(...lats), Math.min(...lngs)],
        [Math.max(...lats), Math.max(...lngs)],
      ]);
      return;
    }
    map.setView(
      [recenterView.latitude, recenterView.longitude],
      zoomForDelta(recenterView.longitudeDelta),
    );
  }, [map, recenterView, fitCoordinates, scopeKey]);
  return null;
}

function ViewReporter({ onViewChange }: { onViewChange?: ReportMapProps["onViewChange"] }) {
  const map = useMap();
  useEffect(() => {
    if (!onViewChange) return;
    const report = () => {
      const center = map.getCenter();
      const bounds = map.getBounds();
      const raw = {
        latitude: center.lat,
        longitude: center.lng,
        latitudeDelta: bounds.getNorth() - bounds.getSouth(),
        longitudeDelta: bounds.getEast() - bounds.getWest(),
      };
      const next = sanitizeMapRegion(clampMapRegion(raw));
      if (regionExceedsJapanZoomLimit(raw) || mapRegionNeedsSnap(raw, next)) {
        map.setView([next.latitude, next.longitude], japanMinZoomLevel(), { animate: false });
      }
      onViewChange(next);
    };
    map.on("move", report);
    map.on("moveend", report);
    map.on("zoomend", report);
    return () => {
      map.off("move", report);
      map.off("moveend", report);
      map.off("zoomend", report);
    };
  }, [map, onViewChange]);
  return null;
}

/** Web map — administrative-region heat polygons; pins when zoomed in. */
export default function ReportMap({
  view,
  recenterView,
  fitCoordinates,
  markers,
  heatCells = [],
  showPins,
  showHeatLabels: _showHeatLabels = false,
  onViewChange,
  scopeKey,
}: ReportMapProps) {
  useEffect(ensureLeafletCss, []);
  const [mapRevealed, setMapRevealed] = useState(false);
  const target = recenterView ?? view;
  const zoom = zoomForDelta(target.longitudeDelta);

  const polygons = useMemo(
    () =>
      heatCells.map((cell) => {
        const shape =
          cell.layer === "prefecture"
            ? getPrefectureBoundary(cell.id)
            : getMunicipalityBoundary(cell.id);
        if (!shape) return null;
        return { cell, rings: boundaryRings(shape) };
      }),
    [heatCells],
  );

  const maskRings = useMemo(() => outsideJapanMaskRings(), []);

  useEffect(() => {
    setMapRevealed(false);
    const timer = setTimeout(() => setMapRevealed(true), 120);
    return () => clearTimeout(timer);
  }, [scopeKey, showPins, heatCells.length]);

  return (
    <div style={{ position: "relative", height: "100%", width: "100%", backgroundColor: "#0f172a" }}>
      <MapContainer
      center={[target.latitude, target.longitude]}
      zoom={zoom}
      minZoom={japanMinZoomLevel()}
      maxBounds={[
        [JAPAN_GEO_BOUNDS.minLat - 2, JAPAN_GEO_BOUNDS.minLng - 2],
        [JAPAN_GEO_BOUNDS.maxLat + 2, JAPAN_GEO_BOUNDS.maxLng + 2],
      ]}
      maxBoundsViscosity={1}
      style={{ height: "100%", width: "100%", backgroundColor: "#0f172a" }}
      attributionControl={false}
      zoomControl
    >
      <TileLayer url={WEB_BASEMAP_TILES} attribution="" />
      <Recenter recenterView={target} fitCoordinates={fitCoordinates} scopeKey={scopeKey} />
      <ViewReporter onViewChange={onViewChange} />
      {maskRings.map((ring, index) => (
        <Polygon
          key={`outside-japan-${index}`}
          positions={ring.map((p) => [p.latitude, p.longitude] as [number, number])}
          pathOptions={{
            color: "transparent",
            fillColor: "#334155",
            fillOpacity: 0.78,
            weight: 0,
          }}
        />
      ))}
      {!showPins &&
        polygons.flatMap((entry) =>
          entry
            ? entry.rings.map((ring, ringIndex) => (
                <Polygon
                  key={`${entry.cell.id}-${ringIndex}`}
                  positions={ring.map((p) => [p.latitude, p.longitude] as [number, number])}
                  pathOptions={{
                    color: entry.cell.color,
                    fillColor: entry.cell.color,
                    fillOpacity: 0.52,
                    weight: 1.5,
                  }}
                />
              ))
            : [],
        )}
      {showPins &&
        markers.map((m) => (
          <CircleMarker
            key={m.id}
            center={[m.latitude, m.longitude]}
            radius={8}
            pathOptions={{ color: "#ffffff", weight: 1, fillColor: m.color, fillOpacity: 0.9 }}
          />
        ))}
    </MapContainer>
      {!mapRevealed ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundColor: "#0f172a",
            zIndex: 500,
            pointerEvents: "none",
          }}
        />
      ) : null}
    </div>
  );
}
