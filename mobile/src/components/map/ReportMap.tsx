import { useMemo, useState } from "react";
import {
  configuredMapEngine,
  detectWebGL,
  selectMapRendererStrategy,
} from "../../../../packages/map/src/index";
import LeafletReportMap from "./LeafletReportMap";
import MapLibreReportMap from "./MapLibreReportMap";
import type { ReportMapProps } from "./types";

/**
 * Strategy host. MapLibre is the default; pass `engine="leaflet"` or set
 * `EXPO_PUBLIC_MAP_ENGINE=leaflet` to use the raster implementation.
 * MapLibre falls back to Leaflet when WebGL is unavailable.
 */
export default function ReportMap(props: ReportMapProps) {
  const [webglAvailable, setWebglAvailable] = useState<boolean | null>(() =>
    typeof document !== "undefined" ? detectWebGL() : true,
  );
  const preferred = props.engine ?? configuredMapEngine();
  const strategy = useMemo(
    () => selectMapRendererStrategy({ engine: preferred, webglAvailable }),
    [preferred, webglAvailable],
  );
  if (strategy.engine === "leaflet") {
    return <LeafletReportMap {...props} />;
  }
  return (
    <MapLibreReportMap {...props} onEngineFallback={() => setWebglAvailable(false)} />
  );
}
