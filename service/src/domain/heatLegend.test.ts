import { test } from "node:test";
import assert from "node:assert/strict";
import { heatColor, heatSinceIso } from "./heatLegend.js";

test("home-page heat colors match the dashboard buckets", () => {
  assert.equal(heatColor(0), "#e2e8f0");
  assert.equal(heatColor(1), "#3b82f6");
  assert.equal(heatColor(10), "#3b82f6");
  assert.equal(heatColor(11), "#06b6d4");
  assert.equal(heatColor(100), "#06b6d4");
  assert.equal(heatColor(101), "#f59e0b");
  assert.equal(heatColor(1000), "#f59e0b");
  assert.equal(heatColor(1001), "#ef4444");
  assert.equal(heatColor(10000), "#ef4444");
  assert.equal(heatColor(10001), "#991b1b");
});

test("time windows match the dashboard chips", () => {
  const now = Date.parse("2026-06-15T00:00:00.000Z");
  assert.equal(heatSinceIso("all", now), null);
  assert.equal(heatSinceIso("24h", now), "2026-06-14T00:00:00.000Z");
  assert.equal(heatSinceIso("7d", now), "2026-06-08T00:00:00.000Z");
  assert.equal(heatSinceIso("30d", now), "2026-05-16T00:00:00.000Z");
});
