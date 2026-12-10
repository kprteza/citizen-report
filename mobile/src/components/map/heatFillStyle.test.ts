import { test } from "node:test";
import assert from "node:assert/strict";
import { heatCellFillColor } from "./heatFillStyle";

test("heatCellFillColor scales lit fill alpha for crossfade", () => {
  const cell = { id: "kanto", layer: "macro" as const, count: 5, color: "#3b82f6" };
  const full = heatCellFillColor(cell, true, 1);
  const half = heatCellFillColor(cell, true, 0.5);
  assert.equal(full, "rgba(59, 130, 246, 0.47843137254901963)");
  assert.notEqual(full, half);
  assert.match(half, /^rgba\(59, 130, 246, /);
});