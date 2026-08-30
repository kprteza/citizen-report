import sharp, { type OverlayOptions } from "sharp";
import type {
  MapRenderer,
  MapRenderRequest,
  RenderedImage,
} from "../../application/ports.js";
import type { GeoPoint } from "../../domain/geo.js";
import { logger } from "../logging/logger.js";

const TILE_SIZE = 256;
const DEFAULT_WIDTH = 600;
const DEFAULT_HEIGHT = 400;
const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const USER_AGENT = "CitizenReport/1.0 (+https://www.citizen-report-japan.com)";

export type TileFetcher = (
  url: string,
) => Promise<{ ok: boolean; status: number; arrayBuffer(): Promise<ArrayBuffer> }>;

export interface OsmStaticMapOptions {
  width?: number;
  height?: number;
  tileUrl?: string;
  fetcher?: TileFetcher;
}

/** Renders PNG static maps from OpenStreetMap tiles (no API key). */
export class OsmStaticMapRenderer implements MapRenderer {
  private readonly width: number;
  private readonly height: number;
  private readonly tileUrl: string;
  private readonly fetcher: TileFetcher;

  constructor(options: OsmStaticMapOptions = {}) {
    this.width = options.width ?? DEFAULT_WIDTH;
    this.height = options.height ?? DEFAULT_HEIGHT;
    this.tileUrl = options.tileUrl ?? TILE_URL;
    this.fetcher = options.fetcher ?? osmTileFetch;
  }

  async render(request: MapRenderRequest): Promise<RenderedImage> {
    if (request.points.length === 0) {
      throw new Error("Map render requires at least one point");
    }
    const data = await renderOsmStaticMap(request, {
      width: this.width,
      height: this.height,
      tileUrl: this.tileUrl,
      fetcher: this.fetcher,
    });
    logger.map("rendered", {
      pointCount: request.points.length,
      drawPath: request.drawPath ?? false,
      bytes: data.length,
      provider: "osm",
    });
    return { data, contentType: "image/png" };
  }
}

export async function renderOsmStaticMap(
  request: MapRenderRequest,
  options: {
    width?: number;
    height?: number;
    tileUrl?: string;
    fetcher?: TileFetcher;
  } = {},
): Promise<Buffer> {
  const width = options.width ?? DEFAULT_WIDTH;
  const height = options.height ?? DEFAULT_HEIGHT;
  const tileUrl = options.tileUrl ?? TILE_URL;
  const fetcher = options.fetcher ?? osmTileFetch;
  const points = request.points;
  const pathPoints = request.routePoints?.length ? request.routePoints : points;

  const bounds = boundsWithPadding(pathPoints.length ? pathPoints : points);
  const zoom = zoomForBounds(bounds, width, height);
  const centerLat = (bounds.north + bounds.south) / 2;
  const centerLon = (bounds.east + bounds.west) / 2;

  const centerX = lonToWorldX(centerLon, zoom);
  const centerY = latToWorldY(centerLat, zoom);
  const topLeftX = centerX - width / 2;
  const topLeftY = centerY - height / 2;

  const tileXStart = Math.floor(topLeftX / TILE_SIZE);
  const tileYStart = Math.floor(topLeftY / TILE_SIZE);
  const tileXEnd = Math.floor((topLeftX + width) / TILE_SIZE);
  const tileYEnd = Math.floor((topLeftY + height) / TILE_SIZE);

  const composites: OverlayOptions[] = [];
  for (let ty = tileYStart; ty <= tileYEnd; ty++) {
    for (let tx = tileXStart; tx <= tileXEnd; tx++) {
      const url = tileUrl.replace("{z}", String(zoom)).replace("{x}", String(tx)).replace("{y}", String(ty));
      const res = await fetcher(url);
      if (!res.ok) {
        throw new Error(`OSM tile fetch failed (${res.status})`);
      }
      const tile = Buffer.from(await res.arrayBuffer());
      composites.push({
        input: tile,
        left: Math.round(tx * TILE_SIZE - topLeftX),
        top: Math.round(ty * TILE_SIZE - topLeftY),
      });
    }
  }

  const pixelPoints = points.map((p) =>
    latLonToPixel(p, centerLat, centerLon, zoom, width, height),
  );
  const routePixels =
    request.drawPath && request.routePoints?.length
      ? request.routePoints.map((p) =>
          latLonToPixel(p, centerLat, centerLon, zoom, width, height),
        )
      : [];

  const svg = buildOverlaySvg(
    pixelPoints,
    request.drawPath ?? false,
    width,
    height,
    routePixels,
  );

  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 236, g: 240, b: 241, alpha: 1 },
    },
  })
    .composite([...composites, { input: Buffer.from(svg), top: 0, left: 0 }])
    .png()
    .toBuffer();
}

interface Bounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

function boundsWithPadding(points: GeoPoint[]): Bounds {
  const lats = points.map((p) => p.latitude);
  const lons = points.map((p) => p.longitude);
  let north = Math.max(...lats);
  let south = Math.min(...lats);
  let east = Math.max(...lons);
  let west = Math.min(...lons);
  const latPad = Math.max((north - south) * 0.25, 0.002);
  const lonPad = Math.max((east - west) * 0.25, 0.002);
  if (north === south) {
    north += latPad;
    south -= latPad;
  } else {
    north += latPad;
    south -= latPad;
  }
  if (east === west) {
    east += lonPad;
    west -= lonPad;
  } else {
    east += lonPad;
    west -= lonPad;
  }
  return { north, south, east, west };
}

function zoomForBounds(bounds: Bounds, width: number, height: number): number {
  for (let zoom = 17; zoom >= 1; zoom--) {
    const xSpan = lonToWorldX(bounds.east, zoom) - lonToWorldX(bounds.west, zoom);
    const ySpan = latToWorldY(bounds.south, zoom) - latToWorldY(bounds.north, zoom);
    if (xSpan <= width * 0.85 && ySpan <= height * 0.75) return zoom;
  }
  return 1;
}

function lonToWorldX(lon: number, zoom: number): number {
  return ((lon + 180) / 360) * TILE_SIZE * 2 ** zoom;
}

function latToWorldY(lat: number, zoom: number): number {
  const rad = (lat * Math.PI) / 180;
  return (
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * TILE_SIZE * 2 ** zoom
  );
}

function latLonToPixel(
  point: GeoPoint,
  centerLat: number,
  centerLon: number,
  zoom: number,
  width: number,
  height: number,
): { x: number; y: number } {
  const cx = lonToWorldX(centerLon, zoom);
  const cy = latToWorldY(centerLat, zoom);
  const px = lonToWorldX(point.longitude, zoom);
  const py = latToWorldY(point.latitude, zoom);
  return {
    x: Math.round(px - cx + width / 2),
    y: Math.round(py - cy + height / 2),
  };
}

function buildOverlaySvg(
  pixels: { x: number; y: number }[],
  drawPath: boolean,
  width: number,
  height: number,
  routePixels: { x: number; y: number }[] = [],
): string {
  const pathPoints = routePixels.length >= 2 ? routePixels : pixels;
  const path =
    drawPath && pathPoints.length >= 2
      ? `<polyline points="${pathPoints.map((p) => `${p.x},${p.y}`).join(" ")}" fill="none" stroke="#d32f2f" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"/>`
      : "";
  const markers = pixels
    .map(
      (p, i) =>
        `<circle cx="${p.x}" cy="${p.y}" r="9" fill="${i === pixels.length - 1 ? "#d32f2f" : "#1565c0"}" stroke="#fff" stroke-width="2"/>`,
    )
    .join("");
  const attribution = `<text x="${width - 8}" y="${height - 8}" text-anchor="end" font-size="10" fill="#555" font-family="sans-serif">© OpenStreetMap</text>`;
  return `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">${path}${markers}${attribution}</svg>`;
}

/** Default fetch with OSM-required User-Agent. */
export function osmTileFetch(url: string): ReturnType<TileFetcher> {
  return fetch(url, { headers: { "User-Agent": USER_AGENT } }) as ReturnType<TileFetcher>;
}
