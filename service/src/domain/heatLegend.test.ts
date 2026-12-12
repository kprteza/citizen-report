import { test } from "node:test";
import assert from "node:assert/strict";
import { heatColor, heatSinceIso } from "./heatLegend.js";

test("home-page heat colors match the dashboard buckets", () => {
  assert.equal(heatColor(0), "#e7f8f4");
  assert.equal(heatColor(1), "#99f6e4");
  assert.equal(heatColor(10), "#99f6e4");
  assert.equal(heatColor(11), "#2dd4bf");
  assert.equal(heatColor(100), "#2dd4bf");
  assert.equal(heatColor(101), "#0d9488");
  assert.equal(heatColor(1000), "#0d9488");
  assert.equal(heatColor(1001), "#0f766e");
  assert.equal(heatColor(10000), "#0f766e");
  assert.equal(heatColor(10001), "#134e4a");
});

test("time windows match the dashboard chips", () => {
  const now = Date.parse("2026-06-15T00:00:00.000Z");
  assert.equal(heatSinceIso("all", now), null);
  assert.equal(heatSinceIso("24h", now), "2026-06-14T00:00:00.000Z");
  assert.equal(heatSinceIso("7d", now), "2026-06-08T00:00:00.000Z");
  assert.equal(heatSinceIso("30d", now), "2026-05-16T00:00:00.000Z");
});
