import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildCitizenMapStyle,
  cameraFromView,
  HEAT_LAYER_IDS,
  japanLngLatMaxBounds,
  japanLngLatMaxBoundsForSize,
  MAP_LAND_COLOR,
  MAP_SEA_COLOR,
  MAPLIBRE_LAYER_IDS,
  minZoomForSize,
  OPENFREEMAP_MAXZOOM,
  OPENFREEMAP_TILES_URL,
  STREET_LAND_COLOR,
  STREET_LAYER_IDS,
  STREET_PARK_COLOR,
  STREET_WATER_COLOR,
  streetHeatPaintOps,
  viewFromBounds,
} from "./maplibreStyle";
import { DARK_TILE_LAND_COLOR } from "./basemap";
import { JAPAN_MIN_FILL, MAPLIBRE_WORLD_PX, japanFillZoom } from "./lock";

test("OpenFreeMap is the vector tile source, not ESRI rasters", () => {
  const style = buildCitizenMapStyle();
  const sources = style.sources as Record<
    string,
    {
      type?: string;
      url?: string;
      tiles?: string[];
      minzoom?: number;
      maxzoom?: number;
      attribution?: string;
    }
  >;
  assert.equal(sources.openmaptiles?.type, "vector");
  assert.equal(sources.openmaptiles?.url, "https://tiles.openfreemap.org/planet");
  assert.equal(sources.openmaptiles?.tiles, undefined);
  assert.equal(sources.openmaptiles?.minzoom, 0);
  assert.equal(sources.openmaptiles?.maxzoom, OPENFREEMAP_MAXZOOM);
  assert.equal(OPENFREEMAP_MAXZOOM, 14);
  assert.equal(sources.openmaptiles?.attribution, "");
  assert.match(OPENFREEMAP_TILES_URL, /tiles\.openfreemap\.org\/planet/);
  const json = JSON.stringify(style);
  assert.doesNotMatch(json, /planet\/\{z\}\/\{x\}\/\{y\}\.pbf/);
  assert.doesNotMatch(json, /arcgisonline|World_Dark_Gray|World_Street_Map|cartocdn/i);
});

test("heatmap land and sea match the dark Japan palette", () => {
  assert.equal(MAP_LAND_COLOR, DARK_TILE_LAND_COLOR);
  assert.equal(MAP_LAND_COLOR, "#232227");
  assert.equal(MAP_SEA_COLOR, "#0c121f");
  const style = buildCitizenMapStyle();
  const layers = style.layers as Array<{ id: string; paint?: Record<string, unknown> }>;
  const bg = layers.find((l) => l.id === MAPLIBRE_LAYER_IDS.background);
  const land = layers.find((l) => l.id === MAPLIBRE_LAYER_IDS.japanLand);
  const internal = layers.find((l) => l.id === MAPLIBRE_LAYER_IDS.internal);
  assert.equal(bg?.paint?.["background-color"], MAP_SEA_COLOR);
  assert.equal(land?.paint?.["fill-color"], MAP_LAND_COLOR);
  assert.deepEqual(internal?.paint?.["line-dasharray"], [1.6, 1.8]);
});

test("street and heat layers are distinct so they can fade independently", () => {
  assert.ok(HEAT_LAYER_IDS.includes(MAPLIBRE_LAYER_IDS.heatFill));
  assert.ok(HEAT_LAYER_IDS.includes(MAPLIBRE_LAYER_IDS.internal));
  assert.ok(!STREET_LAYER_IDS.includes(MAPLIBRE_LAYER_IDS.heatFill as never));
  assert.ok(STREET_LAYER_IDS.includes(MAPLIBRE_LAYER_IDS.roadMinor));
  assert.ok(STREET_LAYER_IDS.length >= 6);
});

test("camera math round-trips a 412px phone viewport", () => {
  const width = 412;
  const height = 822;
  const view = {
    latitude: 35.68,
    longitude: 139.7,
    latitudeDelta: 0.357,
    longitudeDelta: 0.2829,
  };
  const cam = cameraFromView(view, width, height);
  assert.equal(cam.center[0], view.longitude);
  assert.equal(cam.center[1], view.latitude);
  assert.ok(cam.zoom > 8 && cam.zoom < 14);
  const back = viewFromBounds({
    latitude: 35.68,
    longitude: 139.7,
    north: 35.68 + 0.1785,
    south: 35.68 - 0.1785,
    east: 139.7 + 0.14145,
    west: 139.7 - 0.14145,
  });
  assert.ok(Math.abs(back.longitudeDelta - view.longitudeDelta) < 1e-6);
});

test("min zoom equals the fitted Japan camera and is not tighter", () => {
  assert.equal(
    minZoomForSize(412, 915),
    japanFillZoom(412, 915, JAPAN_MIN_FILL, MAPLIBRE_WORLD_PX),
  );
  assert.ok(minZoomForSize(412, 915) < japanFillZoom(412, 915) - 0.5);
  assert.equal(JAPAN_MIN_FILL, 1);
  const [[west, south], [east, north]] = japanLngLatMaxBounds();
  assert.ok(west < 122.1 && east > 145);
  assert.ok(south < 24.1 && north > 45);
  const sized = japanLngLatMaxBoundsForSize(412, 915);
  assert.ok(sized[0][1] < south, "tall-phone maxBounds must extend south of the land box");
  assert.ok(sized[1][1] > north, "tall-phone maxBounds must extend north of the land box");
});

test("street heat paint zeros heat fill and raises the light street sheet", () => {
  const on = streetHeatPaintOps(true);
  const off = streetHeatPaintOps(false);
  const heatOn = on.find((op) => op.layer === MAPLIBRE_LAYER_IDS.heatFill);
  const heatOff = off.find((op) => op.layer === MAPLIBRE_LAYER_IDS.heatFill);
  const roadOn = on.find((op) => op.layer === MAPLIBRE_LAYER_IDS.roadMinor);
  const roadOff = off.find((op) => op.layer === MAPLIBRE_LAYER_IDS.roadMinor);
  const landOn = on.find(
    (op) => op.layer === MAPLIBRE_LAYER_IDS.japanLand && op.property === "fill-color",
  );
  assert.equal(heatOn?.value, 0);
  assert.equal(heatOff?.value, 1);
  assert.equal(roadOn?.value, 1);
  assert.equal(roadOff?.value, 0);
  assert.equal(landOn?.value, STREET_LAND_COLOR);
  assert.equal(STREET_LAND_COLOR, "#f4f3ef");
  assert.equal(STREET_PARK_COLOR, "#d9ead3");
  assert.equal(STREET_WATER_COLOR, "#b8d8f8");
});

test("street heat paint opacities are numbers so MapLibre can interpolate 240ms", () => {
  for (const op of [...streetHeatPaintOps(true), ...streetHeatPaintOps(false)]) {
    if (!/opacity/.test(op.property)) continue;
    assert.equal(typeof op.value, "number", `${op.layer} ${op.property}`);
  }
  assert.equal(
    streetHeatPaintOps(true).some((op) => op.layer === MAPLIBRE_LAYER_IDS.user),
    false,
  );
});

test("street icons overlap so All-time extras cannot hide neighbors", () => {
  const style = buildCitizenMapStyle();
  const layers = style.layers as Array<{
    id: string;
    layout?: Record<string, unknown>;
  }>;
  const icons = layers.find((l) => l.id === MAPLIBRE_LAYER_IDS.icons);
  assert.equal(icons?.layout?.["icon-allow-overlap"], true);
  assert.equal(icons?.layout?.["icon-ignore-placement"], true);
});
