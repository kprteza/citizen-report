import { before, test } from "node:test";
import assert from "node:assert/strict";
import {
  buildLiveTierPayload,
  evaluateSheetFromPayload,
  liveHeatSheet,
} from "./liveTierStandalone";
import { resolveMapTier } from "./mapTier";
import { loadMunicipalitiesForPrefectures, loadPrefectureBoundaries } from "./regions/boundaries";
import { MACRO_REGIONS } from "./regions/macroRegions";
import type { MapRegionView } from "./mapView";

before(() =>
  Promise.all([
    loadPrefectureBoundaries(),
    loadMunicipalitiesForPrefectures(["tokyo", "saitama", "kanagawa"]),
  ]),
);

const START: { heat: "macro"; pins: false } = { heat: "macro", pins: false };

const nationalView: MapRegionView = {
  latitude: 36.2,
  longitude: 139.5,
  latitudeDelta: 22.6256,
  longitudeDelta: 18.1055,
};
const kantoView: MapRegionView = {
  latitude: 36.026,
  longitude: 139.75,
  latitudeDelta: 3.9124,
  longitudeDelta: 2.4256,
};
const tokyoMuniView: MapRegionView = {
  latitude: 35.68,
  longitude: 139.7,
  latitudeDelta: 0.357,
  longitudeDelta: 0.2829,
};
const omeView: MapRegionView = {
  latitude: 35.788,
  longitude: 139.275,
  latitudeDelta: 0.42,
  longitudeDelta: 0.33,
};
const streetView: MapRegionView = {
  latitude: 35.69,
  longitude: 139.7,
  latitudeDelta: 0.02,
  longitudeDelta: 0.02,
};

function canonical(view: MapRegionView) {
  const tier = resolveMapTier(START, view);
  return { heat: tier.heat, street: tier.pins };
}

test("liveHeatSheet matches the deterministic camera → tier rule", () => {
  assert.deepEqual(liveHeatSheet(nationalView), canonical(nationalView));
  assert.deepEqual(liveHeatSheet(kantoView), canonical(kantoView));
  assert.deepEqual(liveHeatSheet(tokyoMuniView), canonical(tokyoMuniView));
  assert.deepEqual(liveHeatSheet(omeView), canonical(omeView));
  assert.deepEqual(liveHeatSheet(streetView), canonical(streetView));
  assert.equal(liveHeatSheet(nationalView).heat, "macro");
  assert.equal(liveHeatSheet(kantoView).heat, "prefecture");
  assert.equal(liveHeatSheet(tokyoMuniView).heat, "municipality");
  assert.equal(liveHeatSheet(omeView).heat, "municipality");
  assert.equal(liveHeatSheet(streetView).street, true);
});

test("zooming out from Ōme to Kanto collapses municipalities at the same point both ways", () => {
  assert.equal(liveHeatSheet(omeView).heat, "municipality");
  assert.equal(liveHeatSheet(kantoView).heat, "prefecture");
  assert.equal(liveHeatSheet(kantoView).street, false);
  assert.deepEqual(liveHeatSheet(kantoView), liveHeatSheet(kantoView));
});

test("WebView payload evaluator matches the in-process sheet on the same cameras", () => {
  const payload = buildLiveTierPayload();
  assert.ok(payload.prefsReady);
  assert.ok(payload.prefs.length >= 40);
  assert.equal(payload.macros.length, MACRO_REGIONS.length);
  for (const view of [nationalView, kantoView, tokyoMuniView, omeView, streetView]) {
    assert.deepEqual(evaluateSheetFromPayload(view, payload), liveHeatSheet(view));
  }
});
