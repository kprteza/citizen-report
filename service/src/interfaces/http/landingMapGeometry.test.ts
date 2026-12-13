import { test } from "node:test";
import assert from "node:assert/strict";
import { LANDING_MAP_VIEWBOX, LANDING_REGIONS } from "./landingRegionGeometry.js";

test("home map uses one dissolved shape per region, including an Okinawa inset", () => {
  const codes = LANDING_REGIONS.map((shape) => shape.code);
  assert.ok(codes.includes("hokkaido"));
  assert.ok(codes.includes("kanto"));
  assert.ok(codes.includes("kyushu"));
  assert.ok(codes.includes("okinawa"));
  assert.equal(codes.length, 9);
  const okinawa = LANDING_REGIONS.find((shape) => shape.code === "okinawa");
  assert.equal(okinawa?.inset, true);
  assert.ok((okinawa?.d.length ?? 0) > 20);
  const [, , width, height] = LANDING_MAP_VIEWBOX.split(" ").map(Number);
  // Web Mercator makes this frame taller than it is wide. The old lon/lat box was wider.
  assert.ok(height / width > 1.15);
});
