import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveRegion, resetRegionDataCache } from "./resolveRegion.js";

test("Ōme coordinates resolve to Tokyo prefecture", () => {
  resetRegionDataCache();
  const region = resolveRegion({ latitude: 35.7883, longitude: 139.2944 });
  assert.equal(region.prefectureCode, "tokyo");
  assert.equal(region.macroRegionCode, "kanto");
  assert.ok(region.municipalityLgCode);
});

test("Osaka coordinates resolve to Osaka prefecture", () => {
  resetRegionDataCache();
  const region = resolveRegion({ latitude: 34.6937, longitude: 135.5023 });
  assert.equal(region.prefectureCode, "osaka");
  assert.equal(region.macroRegionCode, "kansai");
});
