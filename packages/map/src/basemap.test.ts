import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PIN_CLUSTER_RADIUS_MAX,
  PIN_DOT_FILL_OPACITY,
  PIN_DOT_HIT_RADIUS,
  PIN_DOT_RADIUS,
  PIN_DOT_RADIUS_MAX,
  STREET_LABEL_TILE_URL,
  STREET_TILE_KEEP_BUFFER,
  STREET_TILE_UPDATE_WHEN_IDLE,
  STREET_TILE_URL,
  clusterDotRadius,
  pinDotRadiusForZoom,
  streetTilesEnabled,
} from "./basemap";

test("street tiles are ESRI light gray, not GSI contours or CARTO watermarks", () => {
  assert.match(STREET_TILE_URL, /World_Light_Gray_Base/);
  assert.match(STREET_LABEL_TILE_URL, /World_Light_Gray_Reference/);
  assert.doesNotMatch(STREET_TILE_URL, /cyberjapandata|gsi\.go\.jp|cartocdn|apikey|pale|std/i);
  assert.equal(STREET_TILE_KEEP_BUFFER, 4);
  assert.equal(STREET_TILE_UPDATE_WHEN_IDLE, false);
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
