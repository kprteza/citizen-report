import { test } from "node:test";
import assert from "node:assert/strict";
import { LANDING_PREFECTURES } from "./landingMapGeometry.js";

test("home map packages every prefecture and its macro region", () => {
  assert.equal(LANDING_PREFECTURES.length, 47);
  const tokyo = LANDING_PREFECTURES.find((shape) => shape.code === "tokyo");
  assert.equal(tokyo?.macro, "kanto");
  assert.ok(tokyo && tokyo.d.startsWith("M"));
  const macros = new Set(LANDING_PREFECTURES.map((shape) => shape.macro));
  assert.equal(macros.size, 9);
});
