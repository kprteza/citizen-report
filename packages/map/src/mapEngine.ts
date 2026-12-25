export const MAP_ENGINES = ["maplibre", "leaflet"] as const;
export type MapEngine = (typeof MAP_ENGINES)[number];

export const DEFAULT_MAP_ENGINE: MapEngine = "maplibre";

export interface MapRendererStrategy {
  readonly engine: MapEngine;
  readonly usesWebGL: boolean;
  readonly requiresNativeRebuild: boolean;
}

export const MAPLIBRE_STRATEGY: MapRendererStrategy = {
  engine: "maplibre",
  usesWebGL: true,
  requiresNativeRebuild: false,
};

export const LEAFLET_STRATEGY: MapRendererStrategy = {
  engine: "leaflet",
  usesWebGL: false,
  requiresNativeRebuild: false,
};

export function isMapEngine(value: unknown): value is MapEngine {
  return value === "maplibre" || value === "leaflet";
}

/** Optional override from Expo public env (`EXPO_PUBLIC_MAP_ENGINE`). */
export function configuredMapEngine(
  env: Record<string, string | undefined> | undefined = typeof process !== "undefined"
    ? (process.env as Record<string, string | undefined>)
    : undefined,
): MapEngine | null {
  const raw = env?.EXPO_PUBLIC_MAP_ENGINE?.trim().toLowerCase();
  return isMapEngine(raw) ? raw : null;
}

export function detectWebGL(
  canvasFactory: () => { getContext(name: string): unknown } | null = () => {
    if (typeof document === "undefined") return null;
    return document.createElement("canvas");
  },
): boolean {
  try {
    const canvas = canvasFactory();
    if (!canvas) return true;
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

/**
 * MapLibre is the default. An explicit `leaflet` choice always wins.
 * MapLibre falls back to Leaflet when WebGL is known to be unavailable.
 */
export function resolveMapEngine(
  preferred?: MapEngine | null,
  webglAvailable: boolean | null = true,
): MapEngine {
  if (preferred === "leaflet") return "leaflet";
  if (webglAvailable === false) return "leaflet";
  return "maplibre";
}

export function selectMapRendererStrategy(options?: {
  engine?: MapEngine | null;
  webglAvailable?: boolean | null;
}): MapRendererStrategy {
  const engine = resolveMapEngine(options?.engine ?? configuredMapEngine(), options?.webglAvailable);
  return engine === "leaflet" ? LEAFLET_STRATEGY : MAPLIBRE_STRATEGY;
}
