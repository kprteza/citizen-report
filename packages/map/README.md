# @citizen-report/map

One Japan map for the web dashboard and the Expo app. Both draw it with Leaflet. The dashboard is the Expo web build, and the native app loads the same Leaflet page in a WebView. Both import this package.

## What this package owns

- `japanFillZoom(width, height)` — furthest zoom-out. Japan's main islands plus Okinawa stay at least 80% of the viewport on the larger of the width and height ratios. Fractional, recomputed on resize and rotation. The map opens at that zoom. `japanFrameBounds` is the pan limit for that frame. `maxBoundsViscosity` is 1.
- `japanMaxBounds()` — wider pan box used by older callers: Japan, Okinawa, and a 1.5° margin.
- `OUTSIDE_JAPAN_COLOR` — dark sea `#0b1220`.
- `installLeafletPinchLock` — paints the mask, heat fills, and area names onto one canvas inside the active tile container, so a pinch or wheel zoom scales them with the tiles. The map stays hidden until that canvas has punched Japan out of the mask. ESRI Dark Gray Canvas sits under a translucent heat overlay; World Street tiles load only at pin zoom.
- `resolveMapTier` / `nextHeatLayer` / `nextPinMode` — 50% coverage to enter a finer tier and the same 50% to leave it, so zoom-in and zoom-out switch at one point. Prefecture → municipality also opens when exactly one prefecture's **mainland** bbox (largest ring, so Tokyo ignores Ogasawara) fits in the camera while neighbors are clipped, or when the camera is tighter than every mainland bbox and the view center is inside a prefecture. The result is a pure function of the camera; previous tier is ignored. Missing lazy geometry is unknown, not 0%. Multi-tier jumps land in one pass.
- `viewportCoverage`, `DENSITY_BUCKETS`, `heatFillStyle`, `areaLabelsForView` — coverage, palette, and label placement.
- `regions/` — prefecture and municipality outlines, the city catalog, and macro regions.
- `HeatLegend` — static six-stop legend.

## How the consumers use it

The dashboard (`ReportMap.web.tsx`) and the app WebView (`ReportMap.tsx`) both:

1. Create a Leaflet map with fractional zoom (`zoomSnap: 0`) and `maxBoundsViscosity: 1`.
2. After the map has a size, set `minZoom` from `japanFillZoom`, open on Japan at that zoom, and set `maxBounds` from `japanFrameBounds`.
3. Keep the coastline mask as a Leaflet polygon. The pinch lock reads that polygon and redraws it on the tile canvas.
4. Recompute the heat tier when the gesture ends, from the camera at that moment.

`DashboardScreen` passes the time range, issue layer, and report cells into `ReportMap`.

## Tests

From the repo root:

```bash
node --import tsx --test packages/map/src/lock.test.ts packages/map/src/pinchLock.test.ts packages/map/src/mapTier.test.ts packages/map/src/regions/boundaries/boundaries.test.ts mobile/src/domain/mapDensity.test.ts mobile/src/components/map/japanMapLimits.test.ts mobile/src/components/map/areaLabels.test.ts mobile/src/components/map/heatFillStyle.test.ts
```
