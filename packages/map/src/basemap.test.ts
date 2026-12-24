import { test } from "node:test";
import assert from "node:assert/strict";
import { STREET_TILE_URL, streetTilesEnabled } from "./basemap";

test("street tiles are Esri dark gray canvas, not inverted street/terrain imagery", () => {
  assert.match(STREET_TILE_URL, /World_Dark_Gray_Base/);
  assert.doesNotMatch(STREET_TILE_URL, /World_Street_Map|World_Imagery|World_Topo|terrain/i);
});

test("street tiles stay off until municipality or pin zoom", () => {
  assert.equal(streetTilesEnabled("macro"), false);
  assert.equal(streetTilesEnabled("prefecture"), false);
  assert.equal(streetTilesEnabled("municipality"), true);
  assert.equal(streetTilesEnabled("pins"), true);
});
