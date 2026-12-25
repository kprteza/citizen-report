import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PIN_CLUSTER_RADIUS_MAX,
  PIN_DOT_FILL_OPACITY,
  PIN_DOT_HIT_RADIUS,
  PIN_DOT_RADIUS,
  STREET_TILE_URL,
  clusterDotRadius,
  streetTilesEnabled,
} from "./basemap";

test("street tiles are GSI Japan pale, no API key", () => {
  assert.match(STREET_TILE_URL, /cyberjapandata\.gsi\.go\.jp\/xyz\/pale/);
  assert.doesNotMatch(STREET_TILE_URL, /cartocdn|apikey|World_Dark_Gray|World_Imagery|dark_all/i);
});

test("street tiles load only in the pin tier", () => {
  assert.equal(streetTilesEnabled("macro"), false);
  assert.equal(streetTilesEnabled("prefecture"), false);
  assert.equal(streetTilesEnabled("municipality"), false);
  assert.equal(streetTilesEnabled("pins"), true);
});

test("pin dots stay small, translucent, and easy to tap", () => {
  assert.equal(PIN_DOT_RADIUS, 4);
  assert.equal(clusterDotRadius(2), 5);
  assert.equal(clusterDotRadius(12), PIN_CLUSTER_RADIUS_MAX);
  assert.ok(PIN_CLUSTER_RADIUS_MAX <= 6);
  assert.ok(PIN_DOT_FILL_OPACITY >= 0.68 && PIN_DOT_FILL_OPACITY <= 0.75);
  assert.ok(PIN_DOT_HIT_RADIUS >= 12);
});
