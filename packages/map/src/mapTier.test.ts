import { before, test } from "node:test";
import assert from "node:assert/strict";
import {
  createMapTierSession,
  evaluateMapTier,
  loadGeometryForView,
  needsMunicipalityGeometry,
  resolveMapTier,
  type MapTierSamples,
  type MapTierState,
} from "./mapTier";
import { samplePrefectureCoverage } from "./viewportCoverage";
import { heatLayerForView, nextHeatLayer, nextPinMode } from "./mapDensity";
import { loadMunicipalitiesForPrefectures, loadPrefectureBoundaries } from "./regions/boundaries";
import type { MapRegionView } from "./mapView";

before(() =>
  Promise.all([
    loadPrefectureBoundaries(),
    loadMunicipalitiesForPrefectures(["tokyo", "saitama", "kanagawa"]),
  ]),
);

const MACRO: MapTierState = { heat: "macro", pins: false };
const PREFECTURE: MapTierState = { heat: "prefecture", pins: false };
const MUNICIPALITY: MapTierState = { heat: "municipality", pins: false };
const PINS: MapTierState = { heat: "municipality", pins: true };

const nationalView: MapRegionView = {
  latitude: 36.2,
  longitude: 139.5,
  latitudeDelta: 22.6256,
  longitudeDelta: 18.1055,
};
const prefectureView: MapRegionView = {
  latitude: 36.026,
  longitude: 139.75,
  latitudeDelta: 3.9124,
  longitudeDelta: 2.4256,
};
const municipalityView: MapRegionView = {
  latitude: 35.68,
  longitude: 139.7,
  latitudeDelta: 0.357,
  longitudeDelta: 0.2829,
};
const pinView: MapRegionView = {
  latitude: 35.69,
  longitude: 139.7,
  latitudeDelta: 0.02,
  longitudeDelta: 0.02,
};

const known = (value: number): MapTierSamples["region"] => ({
  value,
  known: true,
  upperBound: value,
});
const unknown = (upperBound: number): MapTierSamples["region"] => ({
  value: 0,
  known: false,
  upperBound,
});

const nationalSamples: MapTierSamples = {
  region: known(0.2),
  prefecture: known(0.05),
  municipality: known(0.01),
  soloPrefecture: known(0),
};
const prefectureSamples: MapTierSamples = {
  region: known(0.82),
  prefecture: known(0.28),
  municipality: known(0.04),
  soloPrefecture: known(0),
};
const municipalitySamples: MapTierSamples = {
  region: known(0.99),
  prefecture: known(0.86),
  municipality: known(0.22),
  soloPrefecture: known(0),
};
const pinSamples: MapTierSamples = {
  region: known(1),
  prefecture: known(0.97),
  municipality: known(0.72),
  soloPrefecture: known(0),
};

test("evaluateMapTier jumps national to pins in one pass", () => {
  assert.deepEqual(evaluateMapTier(MACRO, pinSamples), PINS);
});

test("evaluateMapTier jumps pins to national in one pass", () => {
  assert.deepEqual(evaluateMapTier(PINS, nationalSamples), MACRO);
});

test("repeated in/out cycles at the same coverage always land on the same tier", () => {
  let tier = MACRO;
  for (let i = 0; i < 12; i++) {
    tier = evaluateMapTier(tier, pinSamples);
    assert.deepEqual(tier, PINS);
    tier = evaluateMapTier(tier, nationalSamples);
    assert.deepEqual(tier, MACRO);
    tier = evaluateMapTier(tier, prefectureSamples);
    assert.deepEqual(tier, PREFECTURE);
    tier = evaluateMapTier(tier, municipalitySamples);
    assert.deepEqual(tier, MUNICIPALITY);
    tier = evaluateMapTier(tier, prefectureSamples);
    assert.deepEqual(tier, PREFECTURE);
  }
});

test("cold missing geometry refuses to enter; after load it matches warm", () => {
  const region = known(0.95);
  const prefUnknown = unknown(0.92);
  const prefKnown = known(0.88);
  const muniUnknown = unknown(1);
  const muniKnown = known(0.7);

  const cold1 = evaluateMapTier(MACRO, {
    region,
    prefecture: prefUnknown,
    municipality: muniUnknown,
    soloPrefecture: unknown(1),
  });
  assert.deepEqual(cold1, PREFECTURE);

  const cold2 = evaluateMapTier(cold1, {
    region,
    prefecture: prefKnown,
    municipality: muniUnknown,
    soloPrefecture: known(0),
  });
  assert.deepEqual(cold2, MUNICIPALITY);

  const cold3 = evaluateMapTier(cold2, {
    region,
    prefecture: prefKnown,
    municipality: muniKnown,
    soloPrefecture: known(0),
  });
  assert.deepEqual(cold3, PINS);

  const warm = evaluateMapTier(MACRO, {
    region,
    prefecture: prefKnown,
    municipality: muniKnown,
    soloPrefecture: known(0),
  });
  assert.deepEqual(warm, cold3);
});

test("street and heatmap switch at the same 50% coverage both directions", () => {
  const at = {
    region: known(1),
    prefecture: known(1),
    municipality: known(0.5),
    soloPrefecture: known(0),
  };
  const below = {
    region: known(1),
    prefecture: known(1),
    municipality: known(0.499),
    soloPrefecture: known(0),
  };
  assert.deepEqual(evaluateMapTier(MUNICIPALITY, at), PINS);
  assert.deepEqual(evaluateMapTier(PINS, at), PINS);
  assert.deepEqual(evaluateMapTier(PINS, below), MUNICIPALITY);
  assert.deepEqual(evaluateMapTier(MUNICIPALITY, below), MUNICIPALITY);
});

test("tier ignores previous state: same samples from pins or national match", () => {
  const samples = {
    region: known(0.9),
    prefecture: known(0.8),
    municipality: known(0.22),
    soloPrefecture: known(0),
  };
  assert.deepEqual(evaluateMapTier(PINS, samples), evaluateMapTier(MACRO, samples));
  assert.deepEqual(evaluateMapTier(PINS, samples), MUNICIPALITY);
});

test("unknown municipality coverage does not keep pins", () => {
  assert.deepEqual(
    evaluateMapTier(PINS, {
      region: known(0.9),
      prefecture: known(0.8),
      municipality: unknown(1),
      soloPrefecture: known(0),
    }),
    MUNICIPALITY,
  );
});

test("a unique fully-inside mainland opens municipalities without 50% land", () => {
  assert.deepEqual(
    evaluateMapTier(PREFECTURE, {
      region: known(0.9),
      prefecture: known(0.18),
      municipality: known(0.04),
      soloPrefecture: known(1),
    }),
    MUNICIPALITY,
  );
  assert.deepEqual(
    evaluateMapTier(MACRO, {
      region: known(0.9),
      prefecture: known(0.18),
      municipality: known(0.04),
      soloPrefecture: known(0),
    }),
    PREFECTURE,
  );
});

test("bbox upper bound below 50% is not a known enter", () => {
  assert.deepEqual(
    evaluateMapTier(MUNICIPALITY, {
      region: known(0.2),
      prefecture: unknown(0.2),
      municipality: unknown(1),
      soloPrefecture: known(0),
    }),
    MACRO,
  );
});

test("national camera does not load prefecture or municipality rings", async () => {
  assert.equal(needsMunicipalityGeometry(nationalView), false);
  assert.ok(samplePrefectureCoverage(nationalView).upperBound < 0.5);
  await loadGeometryForView(nationalView);
});

test("warm cache: national camera is macro, pin camera is pins", () => {
  assert.equal(heatLayerForView(nationalView), "macro");
  assert.deepEqual(resolveMapTier(MACRO, pinView), PINS);
  assert.deepEqual(resolveMapTier(PINS, nationalView), MACRO);
});

test("warm cache: fast jump wrappers match resolveMapTier", () => {
  assert.equal(nextHeatLayer("macro", pinView), "municipality");
  assert.equal(nextPinMode(false, pinView), true);
  assert.equal(nextHeatLayer("municipality", nationalView), "macro");
  assert.equal(nextPinMode(true, nationalView), false);
});

test("repeated warm zoom cycles at the same coordinates are deterministic", () => {
  let tier: MapTierState = MACRO;
  for (let i = 0; i < 8; i++) {
    tier = resolveMapTier(tier, prefectureView);
    assert.deepEqual(tier, PREFECTURE);
    tier = resolveMapTier(tier, municipalityView);
    assert.deepEqual(tier, MUNICIPALITY);
    tier = resolveMapTier(tier, pinView);
    assert.deepEqual(tier, PINS);
    // Zooming out to municipality scale drops pins (no ward covers 50%) but
    // keeps municipality heat. Previous pin state must not stick.
    tier = resolveMapTier(tier, municipalityView);
    assert.deepEqual(tier, MUNICIPALITY);
    tier = resolveMapTier(tier, prefectureView);
    assert.deepEqual(tier, PREFECTURE);
    tier = resolveMapTier(tier, nationalView);
    assert.deepEqual(tier, MACRO);
  }
});

test("createMapTierSession ignores a stale load after a newer camera", async () => {
  const session = createMapTierSession();
  const stale = session.settle(MACRO, nationalView);
  const fresh = session.settle(MACRO, pinView);
  assert.equal(await stale, null);
  const landed = await fresh;
  assert.ok(landed);
  assert.deepEqual(landed, PINS);
});

test("settleMapTier after load equals a direct warm resolve at the same camera", async () => {
  const session = createMapTierSession();
  const settled = await session.settle(MACRO, pinView);
  assert.deepEqual(settled, resolveMapTier(MACRO, pinView));
  assert.deepEqual(settled, PINS);
});
