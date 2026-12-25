import { test } from "node:test";
import assert from "node:assert/strict";
import { JAPAN_NATIONAL_VIEW } from "./japanMapLimits";
import {
  geometryLodForHeatLayer,
  heatPolygonStroke,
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
  assert.equal(prefectureBorderDisplay(JAPAN_NATIONAL_VIEW, "macro").showLines, false);
  assert.equal(prefectureBorderDisplay(JAPAN_NATIONAL_VIEW, "municipality").showLines, true);
  assert.equal(prefectureBorderDisplay(JAPAN_NATIONAL_VIEW, "pins").showLines, false);
});

test("heat tier drives border LOD, not viewport area alone", () => {
  const areaLod = prefectureDisplayLodForView(JAPAN_NATIONAL_VIEW);
  assert.equal(areaLod, "national");
  const prefHeat = prefectureBorderDisplay(JAPAN_NATIONAL_VIEW, "prefecture");
  assert.equal(prefHeat.lod, geometryLodForHeatLayer("prefecture"));
  assert.equal(prefHeat.lod, "detail");
});

test("heat polygon stroke is solid for region/prefecture and dashed for municipality", () => {
  const view = JAPAN_NATIONAL_VIEW;
  const macro = heatPolygonStroke(
    { id: "kanto", layer: "macro", count: 1, color: "#fff" },
    view,
    true,
    "macro",
  );
  const pref = heatPolygonStroke(
    { id: "13", layer: "prefecture", count: 1, color: "#fff" },
    view,
    true,
    "prefecture",
  );
  const muni = heatPolygonStroke(
    { id: "131016", layer: "municipality", count: 1, color: "#fff" },
    view,
    true,
    "municipality",
  );
  assert.equal(macro.width, 0.9);
  assert.equal(macro.color, "rgba(255, 255, 255, 0.65)");
  assert.equal(macro.dashArray, undefined);
  assert.equal(pref.width, 1.05);
  assert.equal(pref.dashArray, undefined);
  assert.equal(muni.width, 0.85);
  assert.equal(muni.dashArray, "8, 10");
  assert.equal(muni.color, "rgba(15, 23, 42, 0.58)");
  assert.notEqual(muni.color, macro.color);
  assert.ok(pref.width > muni.width);
  const muniCell = { id: "131016", layer: "municipality" as const, count: 1, color: "#fff" };
  const prefCell = { id: "13", layer: "prefecture" as const, count: 1, color: "#fff" };
  assert.match(heatPolygonStroke(muniCell, view, true, "macro").color, /,\s*0\)$/);
  assert.match(heatPolygonStroke(muniCell, view, true, "prefecture").color, /,\s*0\)$/);
  assert.match(heatPolygonStroke(muniCell, view, true, "pins").color, /,\s*0\)$/);
  assert.equal(heatPolygonStroke(muniCell, view, true, "municipality").color, "rgba(15, 23, 42, 0.58)");
  assert.match(heatPolygonStroke(prefCell, view, true, "macro").color, /,\s*0\)$/);
  assert.match(heatPolygonStroke(prefCell, view, true, "pins").color, /,\s*0\)$/);
  assert.equal(heatPolygonStroke(prefCell, view, true, "prefecture").color, pref.color);
  assert.equal(heatPolygonStroke(prefCell, view, true, "municipality").color, pref.color);
});