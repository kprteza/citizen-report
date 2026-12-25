import { test } from "node:test";
import assert from "node:assert/strict";
import {
  nationwideMunicipalityKey,
  parseHeatCountDisk,
  rememberNationwideHeat,
  getCachedNationwideHeat,
  hydrateHeatCountCache,
  resetHeatCountStoreForTests,
} from "./heatCountStore";

test("nationwide cache key is the municipality nationwide payload", () => {
  assert.equal(nationwideMunicipalityKey("all"), "all:municipality:all");
  assert.equal(nationwideMunicipalityKey("biker_gang", "2026-01-01T00:00:00.000Z"), "biker_gang:municipality:2026-01-01T00:00:00.000Z");
});

test("parseHeatCountDisk rejects junk and accepts v1 payloads", () => {
  assert.equal(parseHeatCountDisk(null), null);
  assert.equal(parseHeatCountDisk("{"), null);
  assert.equal(parseHeatCountDisk(JSON.stringify({ version: 2, byKey: {} })), null);
  const ok = parseHeatCountDisk(
    JSON.stringify({
      version: 1,
      byKey: { "all:municipality:all": [{ regionId: "131016", count: 4 }] },
    }),
  );
  assert.equal(ok?.byKey["all:municipality:all"]?.[0]?.count, 4);
});

test("memory cache stores nationwide cells by filter", () => {
  resetHeatCountStoreForTests();
  assert.equal(getCachedNationwideHeat("all"), undefined);
  rememberNationwideHeat("all", undefined, [{ regionId: "131016", count: 9 }]);
  assert.deepEqual(getCachedNationwideHeat("all"), [{ regionId: "131016", count: 9 }]);
  resetHeatCountStoreForTests();
});

test("hydrateHeatCountCache does not clobber in-memory nationwide cells", async () => {
  resetHeatCountStoreForTests();
  rememberNationwideHeat("all", undefined, [{ regionId: "131016", count: 3 }]);
  await hydrateHeatCountCache();
  assert.deepEqual(getCachedNationwideHeat("all"), [{ regionId: "131016", count: 3 }]);
  resetHeatCountStoreForTests();
});
