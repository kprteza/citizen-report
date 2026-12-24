import { test } from "node:test";
import assert from "node:assert/strict";
import { HEAT_FILL_OPACITY, heatCellFillColor, heatOverlayOpacity } from "./heatFillStyle";

test("heat overlay is a nearly opaque warm fill, and zero still paints charcoal land", () => {
  const cell = { id: "kanto", layer: "macro" as const, count: 5, color: "#3b82f6" };
  assert.equal(heatCellFillColor(cell, true, 1), "#3b82f6");
  assert.equal(heatOverlayOpacity(5, 1), HEAT_FILL_OPACITY);
  assert.ok(Math.abs(heatOverlayOpacity(5, 0.5) - HEAT_FILL_OPACITY * 0.5) < 1e-9);
  assert.ok(heatOverlayOpacity(0, 1) > 0.8);
});
