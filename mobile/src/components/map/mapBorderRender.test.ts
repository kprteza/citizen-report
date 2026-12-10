import { test } from "node:test";
import assert from "node:assert/strict";
import { JAPAN_NATIONAL_VIEW } from "./japanMapLimits";
import {
  geometryLodForHeatLayer,
  prefectureBorderDisplay,
  prefectureDisplayLodForView,
  simplifyRing,
  simplifyEpsilonForView,
} from "./mapBorderRender";

test("simplifyRing reduces vertices when epsilon exceeds deviation", () => {
  const ring = [
    { latitude: 35, longitude: 139 },
    { latitude: 35.05, longitude: 139.05 },
    { latitude: 35.1, longitude: 139.1 },
    { latitude: 35.15, longitude: 139.15 },
    { latitude: 35.2, longitude: 139.2 },
  ];
  const out = simplifyRing(ring, 0.08);
  assert.ok(out.length < ring.length);
  assert.equal(out[0], ring[0]);
  assert.equal(out[out.length - 1], ring[ring.length - 1]);
});

test("national view uses coarser simplification than city view", () => {
  const national = simplifyEpsilonForView(JAPAN_NATIONAL_VIEW);
  const city = simplifyEpsilonForView({
    latitude: 35.68,
    longitude: 139.76,
    latitudeDelta: 0.08,
    longitudeDelta: 0.08,
  });
  assert.ok(national > city);
});

test("prefecture heat tier still shows precomputed border lines", () => {
  const d = prefectureBorderDisplay(JAPAN_NATIONAL_VIEW, "prefecture");
  assert.equal(d.showLines, true);
});

test("heat tier drives border LOD, not viewport area alone", () => {
  const areaLod = prefectureDisplayLodForView(JAPAN_NATIONAL_VIEW);
  assert.equal(areaLod, "national");
  const prefHeat = prefectureBorderDisplay(JAPAN_NATIONAL_VIEW, "prefecture");
  assert.equal(prefHeat.lod, geometryLodForHeatLayer("prefecture"));
  assert.equal(prefHeat.lod, "regional");
});