import { test } from "node:test";
import assert from "node:assert/strict";
import { LANDING_MAP_VIEWBOX, LANDING_REGIONS } from "./landingRegionGeometry.js";

test("home map matches the shared full-Japan Web Mercator macro map", () => {
  const codes = LANDING_REGIONS.map((shape) => shape.code);
  assert.ok(codes.includes("hokkaido"));
  assert.ok(codes.includes("kanto"));
  assert.ok(codes.includes("kyushu"));
  assert.ok(codes.includes("okinawa"));
  assert.equal(codes.length, 9);
  for (const shape of LANDING_REGIONS) {
    assert.ok(shape.d.length > 20, `${shape.code} fill path`);
    assert.ok(shape.strokeD.length > 20, `${shape.code} exterior stroke path`);
    assert.ok(Number.isFinite(shape.labelX) && Number.isFinite(shape.labelY), `${shape.code} label`);
    assert.ok(shape.nameJa.length > 0 && shape.nameEn.length > 0, `${shape.code} names`);
  }
  const hokkaido = LANDING_REGIONS.find((shape) => shape.code === "hokkaido")!;
  const okinawa = LANDING_REGIONS.find((shape) => shape.code === "okinawa")!;
  // Full-Japan Mercator framing puts Hokkaido northeast and Okinawa southwest (no inset shift).
  assert.ok(hokkaido.labelX > okinawa.labelX);
  assert.ok(hokkaido.labelY < okinawa.labelY);
  const [, , width, height] = LANDING_MAP_VIEWBOX.split(" ").map(Number);
  // 1:1 Web Mercator JAPAN_FIT_BOX makes this frame taller than it is wide.
  assert.ok(height / width > 1.15);
});
