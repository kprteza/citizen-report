import { test } from "node:test";
import assert from "node:assert/strict";
import { heatCrossfadeEase, heatCrossfadeWeights } from "./heatCrossfade";

test("heatCrossfadeEase is monotone 0→1", () => {
  assert.equal(heatCrossfadeEase(0), 0);
  assert.equal(heatCrossfadeEase(1), 1);
  assert.ok(heatCrossfadeEase(0.5) > 0.4 && heatCrossfadeEase(0.5) < 0.6);
});

test("heatCrossfadeWeights sum to 1", () => {
  const w = heatCrossfadeWeights(0.35);
  assert.ok(Math.abs(w.incoming + w.outgoing - 1) < 0.0001);
});