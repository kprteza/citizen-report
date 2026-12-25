import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_MAP_ENGINE,
  LEAFLET_STRATEGY,
  MAPLIBRE_STRATEGY,
  configuredMapEngine,
  detectWebGL,
  resolveMapEngine,
  selectMapRendererStrategy,
} from "./mapEngine";

test("MapLibre is the default active strategy", () => {
  assert.equal(DEFAULT_MAP_ENGINE, "maplibre");
  assert.equal(selectMapRendererStrategy().engine, "maplibre");
  assert.equal(selectMapRendererStrategy().usesWebGL, true);
  assert.equal(selectMapRendererStrategy().requiresNativeRebuild, false);
});

test("an explicit leaflet preference never uses MapLibre", () => {
  assert.equal(resolveMapEngine("leaflet", true), "leaflet");
  assert.equal(resolveMapEngine("leaflet", false), "leaflet");
  assert.equal(selectMapRendererStrategy({ engine: "leaflet", webglAvailable: true }).engine, "leaflet");
  assert.equal(selectMapRendererStrategy({ engine: "leaflet" }), LEAFLET_STRATEGY);
});

test("MapLibre falls back to Leaflet when WebGL is unavailable", () => {
  assert.equal(resolveMapEngine("maplibre", false), "leaflet");
  assert.equal(resolveMapEngine(null, false), "leaflet");
  assert.equal(selectMapRendererStrategy({ webglAvailable: false }), LEAFLET_STRATEGY);
  assert.equal(selectMapRendererStrategy({ engine: "maplibre", webglAvailable: true }), MAPLIBRE_STRATEGY);
});

test("configuredMapEngine reads EXPO_PUBLIC_MAP_ENGINE", () => {
  assert.equal(configuredMapEngine({ EXPO_PUBLIC_MAP_ENGINE: "leaflet" }), "leaflet");
  assert.equal(configuredMapEngine({ EXPO_PUBLIC_MAP_ENGINE: "maplibre" }), "maplibre");
  assert.equal(configuredMapEngine({ EXPO_PUBLIC_MAP_ENGINE: "nope" }), null);
  assert.equal(configuredMapEngine({}), null);
});

test("detectWebGL is true when a context exists and false otherwise", () => {
  assert.equal(
    detectWebGL(() => ({ getContext: (name: string) => (name === "webgl2" ? {} : null) })),
    true,
  );
  assert.equal(
    detectWebGL(() => ({ getContext: () => null })),
    false,
  );
});
