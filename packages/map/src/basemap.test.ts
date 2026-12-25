import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PIN_CLUSTER_RADIUS_MAX,
  PIN_DOT_FILL_OPACITY,
  PIN_DOT_HIT_RADIUS,
  PIN_DOT_RADIUS,
  PIN_DOT_RADIUS_MAX,
  CLUSTER_DOT_COLOR,
  STREET_CROSSFADE_CSS,
  STREET_CROSSFADE_MS,
  TILE_BLEED_PX,
  STREET_TILE_DETECT_RETINA,
  STREET_TILE_KEEP_BUFFER,
  STREET_TILE_UPDATE_WHEN_IDLE,
  STREET_TILE_UPDATE_WHEN_ZOOMING,
  STREET_TILE_URL,
  STREET_TILE_CLASS,
  STREET_TILE_LEAFLET_OPTIONS,
  DARK_TILE_URL,
  DARK_TILE_CLASS,
  DARK_TILE_KEEP_BUFFER,
  DARK_TILE_LAND_COLOR,
  DARK_TILE_LEAFLET_OPTIONS,
  streetTileUrlFor,
  streetTilesAroundView,
  clusterDotRadius,
  pinDotRadiusForZoom,
  streetTilesEnabled,
} from "./basemap";

test("Leaflet street tiles are ESRI World Street CDN, not GSI clutter or CARTO watermarks", () => {
  assert.match(STREET_TILE_URL, /arcgisonline\.com\/ArcGIS\/rest\/services\/World_Street_Map/);
  assert.match(STREET_TILE_URL, /\{z\}\/\{y\}\/\{x\}/);
  assert.doesNotMatch(
    STREET_TILE_URL,
    /cyberjapandata|gsi\.go\.jp|cartocdn|apikey|pale|std|light_all|Light_Gray|openstreetmap\.fr\/hot/i,
  );
  assert.match(DARK_TILE_URL, /World_Dark_Gray_Base/);
  assert.doesNotMatch(DARK_TILE_URL, /Dark_Gray_Reference|cartocdn|dark_all|dark_nolabels|apikey/i);
  assert.equal(TILE_BLEED_PX, 1);
  assert.equal(DARK_TILE_CLASS, "cr-dark-tiles");
  assert.equal(DARK_TILE_LAND_COLOR, "#232227");
  assert.equal(DARK_TILE_KEEP_BUFFER, 4);
  assert.equal(DARK_TILE_LEAFLET_OPTIONS.keepBuffer, DARK_TILE_KEEP_BUFFER);
  assert.equal(DARK_TILE_LEAFLET_OPTIONS.pane, "cr-dark");
  assert.equal(STREET_TILE_CLASS, "cr-street-tiles");
  assert.equal(STREET_TILE_KEEP_BUFFER, 3);
  assert.equal(STREET_TILE_UPDATE_WHEN_IDLE, false);
  assert.equal(STREET_TILE_UPDATE_WHEN_ZOOMING, false);
  assert.equal(STREET_TILE_DETECT_RETINA, true);
  assert.equal(STREET_CROSSFADE_MS, 240);
  assert.equal(STREET_CROSSFADE_CSS, "opacity 240ms ease");
  assert.equal(STREET_TILE_LEAFLET_OPTIONS.pane, "cr-street");
  assert.equal(CLUSTER_DOT_COLOR, "#7f759c");
});

test("street tiles load only in the pin tier", () => {
  assert.equal(streetTilesEnabled("macro"), false);
  assert.equal(streetTilesEnabled("prefecture"), false);
  assert.equal(streetTilesEnabled("municipality"), false);
  assert.equal(streetTilesEnabled("pins"), true);
});

test("pin dots stay translucent and grow from entry to deep street zoom", () => {
  assert.ok(PIN_DOT_RADIUS >= 5 && PIN_DOT_RADIUS <= 6);
  assert.ok(PIN_DOT_RADIUS_MAX >= 7 && PIN_DOT_RADIUS_MAX <= 9);
  assert.ok(pinDotRadiusForZoom(13) <= PIN_DOT_RADIUS + 0.05);
  assert.ok(pinDotRadiusForZoom(18) >= PIN_DOT_RADIUS_MAX - 0.05);
  assert.ok(pinDotRadiusForZoom(18) > pinDotRadiusForZoom(13));
  assert.ok(clusterDotRadius(2, 18) > clusterDotRadius(2, 13));
  assert.ok(clusterDotRadius(12, 18) <= PIN_CLUSTER_RADIUS_MAX);
  assert.ok(PIN_DOT_FILL_OPACITY >= 0.68 && PIN_DOT_FILL_OPACITY <= 0.75);
  assert.ok(PIN_DOT_HIT_RADIUS >= 12);
});

test("streetTilesAroundView pads a ring of tiles around the viewport", () => {
  const tiles = streetTilesAroundView(
    { latitude: 35.68, longitude: 139.76, latitudeDelta: 0.02, longitudeDelta: 0.02 },
    2,
    15,
  );
  assert.ok(tiles.length > 9);
  assert.ok(tiles.every((tile) => tile.z === 15));
  const url = streetTileUrlFor(tiles[0]!);
  assert.match(url, /World_Street_Map\/MapServer\/tile\/15\//);
  assert.doesNotMatch(url, /\{[sxyz]\}/);
});
