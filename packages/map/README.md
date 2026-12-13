# @citizen-report/map

One Japan map for the web dashboard and the Expo app. Both draw it with Leaflet. The app’s WebView and the dashboard import this package for the lock, the sea mask color, and how far the user may zoom out. Tier selection, coverage, the warm palette, and the boundary files live in `mobile/src` and are imported by both screens (`DashboardScreen`, `ReportMap`, `ReportMap.web`) so the numbers cannot drift.

## What this package owns

- `japanMaxBounds()` — pan limit: Japan, Okinawa, and a 1.5° margin. Viscosity is 1, so a drag past the edge stops.
- `minZoomBelowJapanFit(fitZoom)` — `fitZoom` is measured from the current map size with `map.getBoundsZoom` on the main-island box. The user can go two zoom steps further out, then no further.
- `OUTSIDE_JAPAN_COLOR` — flat dark sea drawn over every other country. Japan’s land is a hole, so streets and place names on the dark tiles stay visible under the heat.

## How the consumers use it

The dashboard (`ReportMap.web.tsx`) and the app WebView (`ReportMap.tsx`) both:

1. Create a Leaflet map with `maxBounds` from `japanMaxBounds()` and `maxBoundsViscosity: 1`.
2. After the map has a size, fit the main islands, read that zoom, and call `map.setMinZoom(minZoomBelowJapanFit(fitZoom))`.
3. Paint one even-odd polygon: the world, with each Japanese coastline as a hole, filled with `OUTSIDE_JAPAN_COLOR`.
4. Draw heat polygons in the overlay pane with the SVG renderer. `installLeafletPinchLock` redraws those paths in the current layer-pixel space on every pinch frame, so they stay on the coastline instead of riding a CSS scale that lags the tiles. The dark-tile filter sits on the tile images, not on `.leaflet-tile-pane`. On iOS the SVG zoom transform is a plain `translate()` because WebKit mis-reads `translate3d()` together with the viewBox. The tier (region, prefecture, municipality, pins) is recomputed only when the gesture ends, using `nextHeatLayer` / `nextPinMode` in `mobile/src/domain/mapDensity.ts` (50% to enter, 45% to leave).

`DashboardScreen` passes the time range, issue layer, and report cells into `ReportMap`. The screen does not contain a second copy of the tier math.

## Tests

From the repo root:

```bash
node --import tsx --test packages/map/src/lock.test.ts packages/map/src/pinchLock.test.ts
node --import tsx --test mobile/src/domain/mapDensity.test.ts
```

The tier tests live next to `mapDensity.ts` because they load the boundary files.
