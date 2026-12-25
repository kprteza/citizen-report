import { test } from "node:test";
import assert from "node:assert/strict";
import { HEAT_FILL_OPACITY, heatCellFillColor, heatOverlayOpacity } from "./heatFillStyle";

test("heat overlay is a translucent fill so the dark basemap shows through", () => {
  const cell = { id: "kanto", layer: "macro" as const, count: 5, color: "#16a34a" };
  assert.equal(heatCellFillColor(cell, true, 1), "#16a34a");
  assert.equal(heatOverlayOpacity(5, 1), HEAT_FILL_OPACITY);
  assert.ok(HEAT_FILL_OPACITY >= 0.38 && HEAT_FILL_OPACITY <= 0.45);
  assert.ok(Math.abs(heatOverlayOpacity(5, 0.5) - HEAT_FILL_OPACITY * 0.5) < 1e-9);
  assert.ok(heatOverlayOpacity(0, 1) >= 0.35 && heatOverlayOpacity(0, 1) <= 0.42);
  assert.equal(heatOverlayOpacity(-1, 1), 0);
});
