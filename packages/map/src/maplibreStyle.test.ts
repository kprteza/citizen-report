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
  HEAT_GEOJSON_MAXZOOM,
  HEAT_GEOJSON_TOLERANCE,
  MAPLIBRE_LAYER_IDS,
  MAPLIBRE_SOURCE_IDS,
  minZoomForSize,
  OPENFREEMAP_MAXZOOM,
  OPENFREEMAP_TILES_URL,
  STREET_LAND_COLOR,
  STREET_LAYER_IDS,
  STREET_PARK_COLOR,
  STREET_WATER_COLOR,
  sheetPaintOps,
  streetHeatPaintOps,
  viewFromBounds,
} from "./maplibreStyle";
import {
  ADMIN_BORDER_MACRO_COLOR,
  ADMIN_BORDER_MACRO_WIDTH,
  ADMIN_BORDER_MACRO_WIDTH_STOPS,
  ADMIN_BORDER_MUNICIPALITY_COLOR,
  ADMIN_BORDER_MUNICIPALITY_DASHARRAY,
  ADMIN_BORDER_MUNICIPALITY_WIDTH,
  ADMIN_BORDER_MUNICIPALITY_WIDTH_STOPS,
  ADMIN_BORDER_PREFECTURE_WIDTH,
  ADMIN_BORDER_PREFECTURE_WIDTH_STOPS,
  adminLineWidthExpression,
} from "./adminBorders";
import {
  CLUSTER_DOT_COLOR,
  CLUSTER_DOT_HALO_COLOR,
  CLUSTER_DOT_HALO_OPACITY,
  DARK_TILE_LAND_COLOR,
  PIN_DOT_FILL_OPACITY,
  REPORT_CLUSTER_MAX_ZOOM,
  REPORT_CLUSTER_MIN_POINTS,
  REPORT_CLUSTER_RADIUS,
} from "./basemap";
import { JAPAN_MIN_FILL, MAPLIBRE_WORLD_PX, japanFillZoom } from "./lock";

test("region and prefecture heat live in their own GeoJSON sources", () => {
  const style = buildCitizenMapStyle();
  const sources = style.sources as Record<string, { type?: string }>;
  assert.equal(sources[MAPLIBRE_SOURCE_IDS.heatMacro]?.type, "geojson");
  assert.equal(sources[MAPLIBRE_SOURCE_IDS.heatPrefecture]?.type, "geojson");
  assert.equal(sources[MAPLIBRE_SOURCE_IDS.heat]?.type, "geojson");
  const layers = style.layers as Array<{
    id: string;
    source?: string;
    paint?: Record<string, unknown>;
  }>;
  const macro = layers.find((l) => l.id === MAPLIBRE_LAYER_IDS.heatMacro);
  const pref = layers.find((l) => l.id === MAPLIBRE_LAYER_IDS.heatPrefecture);
  const muni = layers.find((l) => l.id === MAPLIBRE_LAYER_IDS.heatFill);
  assert.equal(macro?.source, MAPLIBRE_SOURCE_IDS.heatMacro);
  assert.equal(pref?.source, MAPLIBRE_SOURCE_IDS.heatPrefecture);
  assert.equal(muni?.source, MAPLIBRE_SOURCE_IDS.heat);
  assert.equal(macro?.paint?.["fill-opacity"], 1);
  assert.equal(pref?.paint?.["fill-opacity"], 0);
  assert.equal(muni?.paint?.["fill-opacity"], 0);
  const sourcesFull = style.sources as Record<
    string,
    { promoteId?: string; tolerance?: number; maxzoom?: number }
  >;
  assert.equal(sourcesFull[MAPLIBRE_SOURCE_IDS.heat]?.promoteId, "code");
  assert.equal(sourcesFull[MAPLIBRE_SOURCE_IDS.heatMacro]?.promoteId, "code");
  assert.equal(sourcesFull[MAPLIBRE_SOURCE_IDS.heatPrefecture]?.promoteId, "code");
  assert.equal(sourcesFull[MAPLIBRE_SOURCE_IDS.heat]?.tolerance, HEAT_GEOJSON_TOLERANCE);
  assert.equal(sourcesFull[MAPLIBRE_SOURCE_IDS.heatMacro]?.tolerance, 0.3);
  assert.equal(sourcesFull[MAPLIBRE_SOURCE_IDS.heatPrefecture]?.maxzoom, HEAT_GEOJSON_MAXZOOM);
  assert.equal(MAPLIBRE_SOURCE_IDS.heat, "cr-heat-municipality");
  assert.equal(JSON.stringify(macro?.paint?.["fill-color"]).includes("feature-state"), true);
});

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
  const ofmLayers = (style.layers as Array<{ "source-layer"?: string }>).filter((layer) =>
    /boundary|admin/i.test(layer["source-layer"] ?? ""),
  );
  assert.equal(ofmLayers.length, 0, "OpenFreeMap admin/boundary layers must stay off the heat sheet");
});

test("heatmap land and sea match the dark Japan palette", () => {
  assert.equal(MAP_LAND_COLOR, DARK_TILE_LAND_COLOR);
  assert.equal(MAP_LAND_COLOR, "#232227");
  assert.equal(MAP_SEA_COLOR, "#0c121f");
  const style = buildCitizenMapStyle();
  const layers = style.layers as Array<{
    id: string;
    paint?: Record<string, unknown>;
    layout?: Record<string, unknown>;
    filter?: unknown;
  }>;
  const bg = layers.find((l) => l.id === MAPLIBRE_LAYER_IDS.background);
  const land = layers.find((l) => l.id === MAPLIBRE_LAYER_IDS.japanLand);
  const macro = layers.find((l) => l.id === MAPLIBRE_LAYER_IDS.internalMacro);
  const pref = layers.find((l) => l.id === MAPLIBRE_LAYER_IDS.internalPrefecture);
  const muni = layers.find((l) => l.id === MAPLIBRE_LAYER_IDS.internalMunicipality);
  assert.equal(bg?.paint?.["background-color"], MAP_SEA_COLOR);
  assert.equal(land?.paint?.["fill-color"], MAP_LAND_COLOR);
  assert.deepEqual(macro?.paint?.["line-width"], adminLineWidthExpression(ADMIN_BORDER_MACRO_WIDTH_STOPS));
  assert.equal(macro?.paint?.["line-color"], ADMIN_BORDER_MACRO_COLOR);
  assert.equal(macro?.paint?.["line-color"], "rgba(255, 255, 255, 0.65)");
  assert.equal(macro?.paint?.["line-dasharray"], undefined);
  assert.deepEqual(macro?.filter, ["==", ["get", "role"], "stroke"]);
  assert.equal(macro?.layout?.["line-cap"], "round");
  assert.deepEqual(pref?.paint?.["line-width"], adminLineWidthExpression(ADMIN_BORDER_PREFECTURE_WIDTH_STOPS));
  assert.equal(pref?.paint?.["line-dasharray"], undefined);
  assert.deepEqual(pref?.filter, ["==", ["get", "role"], "stroke"]);
  assert.equal(pref?.layout?.["line-cap"], "round");
  assert.deepEqual(muni?.paint?.["line-width"], adminLineWidthExpression(ADMIN_BORDER_MUNICIPALITY_WIDTH_STOPS));
  assert.deepEqual(muni?.paint?.["line-dasharray"], ADMIN_BORDER_MUNICIPALITY_DASHARRAY);
  assert.equal(macro?.paint?.["line-opacity"], 1);
  assert.equal(pref?.paint?.["line-opacity"], 0);
  assert.equal(muni?.paint?.["line-color"], ADMIN_BORDER_MUNICIPALITY_COLOR);
  assert.equal(muni?.paint?.["line-color"], "rgba(15, 23, 42, 0.58)");
  assert.equal(muni?.paint?.["line-opacity"], 0);
  assert.deepEqual(muni?.filter, ["==", ["get", "role"], "stroke"]);
  assert.equal(muni?.layout?.["line-cap"], "butt");
  assert.ok(ADMIN_BORDER_MACRO_WIDTH > ADMIN_BORDER_PREFECTURE_WIDTH);
  assert.ok(ADMIN_BORDER_PREFECTURE_WIDTH > ADMIN_BORDER_MUNICIPALITY_WIDTH);
  assert.equal(ADMIN_BORDER_MACRO_WIDTH, 1.8);
  assert.equal(ADMIN_BORDER_PREFECTURE_WIDTH, 1.05);
  assert.equal(ADMIN_BORDER_MUNICIPALITY_WIDTH, 0.85);
  assert.deepEqual(ADMIN_BORDER_MACRO_WIDTH_STOPS[0], [3.5, 0.9]);
  assert.deepEqual(ADMIN_BORDER_MACRO_WIDTH_STOPS[ADMIN_BORDER_MACRO_WIDTH_STOPS.length - 1], [11, 1.8]);
  assert.deepEqual(ADMIN_BORDER_MUNICIPALITY_DASHARRAY, [3.5, 4.5]);
});

test("street and heat layers are distinct so they can fade independently", () => {
  assert.ok(HEAT_LAYER_IDS.includes(MAPLIBRE_LAYER_IDS.heatFill));
  assert.ok(HEAT_LAYER_IDS.includes(MAPLIBRE_LAYER_IDS.internalMacro));
  assert.ok(HEAT_LAYER_IDS.includes(MAPLIBRE_LAYER_IDS.internalPrefecture));
  assert.ok(HEAT_LAYER_IDS.includes(MAPLIBRE_LAYER_IDS.internalMunicipality));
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
  const macroOff = off.find((op) => op.layer === MAPLIBRE_LAYER_IDS.heatMacro);
  const muniOff = off.find((op) => op.layer === MAPLIBRE_LAYER_IDS.heatFill);
  const roadOn = on.find((op) => op.layer === MAPLIBRE_LAYER_IDS.roadMinor);
  const roadOff = off.find((op) => op.layer === MAPLIBRE_LAYER_IDS.roadMinor);
  const landOn = on.find(
    (op) => op.layer === MAPLIBRE_LAYER_IDS.japanLand && op.property === "fill-color",
  );
  assert.equal(heatOn?.value, 0);
  assert.equal(macroOff?.value, 1);
  assert.equal(muniOff?.value, 0);
  assert.equal(roadOn?.value, 1);
  assert.equal(roadOff?.value, 0);
  assert.equal(landOn?.value, STREET_LAND_COLOR);
  assert.equal(STREET_LAND_COLOR, "#f4f3ef");
  assert.equal(STREET_PARK_COLOR, "#d9ead3");
  assert.equal(STREET_WATER_COLOR, "#b8d8f8");
});

test("heat fills and admin borders follow the four-tier zoom matrix", () => {
  const op = (
    heat: "macro" | "prefecture" | "municipality",
    street: boolean,
    layer: string,
    property: string,
  ) => sheetPaintOps(heat, street).find((entry) => entry.layer === layer && entry.property === property)?.value;
  const rows = [
    {
      name: "region",
      heat: "macro" as const,
      street: false,
      fills: { macro: 1, pref: 0, muni: 0 },
      borders: { macro: 1, pref: 0, muni: 0 },
      dots: 0,
      icons: 0,
    },
    {
      name: "prefecture",
      heat: "prefecture" as const,
      street: false,
      fills: { macro: 0, pref: 1, muni: 0 },
      borders: { macro: 1, pref: 1, muni: 0 },
      dots: 0,
      icons: 0,
    },
    {
      name: "municipality",
      heat: "municipality" as const,
      street: false,
      fills: { macro: 0, pref: 0, muni: 1 },
      borders: { macro: 1, pref: 1, muni: 1 },
      dots: PIN_DOT_FILL_OPACITY,
      icons: 0,
    },
    {
      name: "street",
      heat: "municipality" as const,
      street: true,
      fills: { macro: 0, pref: 0, muni: 0 },
      borders: { macro: 0, pref: 0, muni: 0 },
      dots: 0,
      icons: 1,
    },
  ];
  for (const row of rows) {
    assert.equal(op(row.heat, row.street, MAPLIBRE_LAYER_IDS.heatMacro, "fill-opacity"), row.fills.macro, `${row.name} heat-macro`);
    assert.equal(op(row.heat, row.street, MAPLIBRE_LAYER_IDS.heatPrefecture, "fill-opacity"), row.fills.pref, `${row.name} heat-pref`);
    assert.equal(op(row.heat, row.street, MAPLIBRE_LAYER_IDS.heatFill, "fill-opacity"), row.fills.muni, `${row.name} heat-muni`);
    assert.equal(op(row.heat, row.street, MAPLIBRE_LAYER_IDS.internalMacro, "line-opacity"), row.borders.macro, `${row.name} border-macro`);
    assert.equal(op(row.heat, row.street, MAPLIBRE_LAYER_IDS.internalPrefecture, "line-opacity"), row.borders.pref, `${row.name} border-pref`);
    assert.equal(op(row.heat, row.street, MAPLIBRE_LAYER_IDS.internalMunicipality, "line-opacity"), row.borders.muni, `${row.name} border-muni`);
    assert.equal(op(row.heat, row.street, MAPLIBRE_LAYER_IDS.dots, "circle-opacity"), row.dots, `${row.name} dots`);
    assert.equal(op(row.heat, row.street, MAPLIBRE_LAYER_IDS.icons, "icon-opacity"), row.icons, `${row.name} icons`);
    assert.equal(op(row.heat, row.street, MAPLIBRE_LAYER_IDS.coast, "line-opacity"), 0, `${row.name} coast`);
  }
  assert.equal(streetHeatPaintOps(true).find((e) => e.layer === MAPLIBRE_LAYER_IDS.internalPrefecture)?.value, 0);
  assert.equal(streetHeatPaintOps(false).find((e) => e.layer === MAPLIBRE_LAYER_IDS.internalPrefecture)?.value, 0);
  for (const heat of ["macro", "prefecture", "municipality"] as const) {
    const pref = sheetPaintOps(heat, false).find(
      (entry) => entry.layer === MAPLIBRE_LAYER_IDS.internalPrefecture && entry.property === "line-opacity",
    );
    assert.equal(typeof pref?.value, "number", heat);
  }
});

test("sheet paint cross-fades one heat fill at a time via numeric opacity", () => {
  const layers = [
    MAPLIBRE_LAYER_IDS.heatMacro,
    MAPLIBRE_LAYER_IDS.heatPrefecture,
    MAPLIBRE_LAYER_IDS.heatFill,
  ];
  for (const heat of ["macro", "prefecture", "municipality"] as const) {
    const ops = sheetPaintOps(heat, false);
    for (const layer of layers) {
      const op = ops.find((entry) => entry.layer === layer && entry.property === "fill-opacity");
      assert.equal(typeof op?.value, "number", `${heat} ${layer}`);
      assert.equal(
        op?.value,
        layer ===
          (heat === "macro"
            ? MAPLIBRE_LAYER_IDS.heatMacro
            : heat === "prefecture"
              ? MAPLIBRE_LAYER_IDS.heatPrefecture
              : MAPLIBRE_LAYER_IDS.heatFill)
          ? 1
          : 0,
        `${heat} ${layer}`,
      );
    }
    assert.equal(
      ops.find((op) => op.layer === MAPLIBRE_LAYER_IDS.icons && op.property === "icon-opacity")
        ?.value,
      0,
    );
  }
  const street = sheetPaintOps("municipality", true);
  assert.equal(
    street.find((op) => op.layer === MAPLIBRE_LAYER_IDS.heatFill && op.property === "fill-opacity")
      ?.value,
    0,
  );
  assert.equal(
    street.find((op) => op.layer === MAPLIBRE_LAYER_IDS.icons && op.property === "icon-opacity")
      ?.value,
    1,
  );
  const json = JSON.stringify(buildCitizenMapStyle());
  assert.doesNotMatch(json, /"visibility"\s*:\s*"none"/);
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

test("municipality overlay dots are MapLibre-clustered report points, not numbered bubbles", () => {
  const style = buildCitizenMapStyle();
  const dots = (style.sources as Record<string, Record<string, unknown>>)[MAPLIBRE_SOURCE_IDS.dots];
  assert.equal(dots?.type, "geojson");
  assert.equal(dots?.cluster, true);
  assert.equal(dots?.clusterMaxZoom, REPORT_CLUSTER_MAX_ZOOM);
  assert.equal(dots?.clusterRadius, REPORT_CLUSTER_RADIUS);
  assert.equal(dots?.clusterMinPoints, REPORT_CLUSTER_MIN_POINTS);
  assert.equal(REPORT_CLUSTER_MAX_ZOOM, 10);
  assert.equal(REPORT_CLUSTER_RADIUS, 20);
  assert.equal(REPORT_CLUSTER_MIN_POINTS, 2);
  const layers = style.layers as Array<{
    id: string;
    type?: string;
    source?: string;
    paint?: Record<string, unknown>;
    layout?: Record<string, unknown>;
  }>;
  const halo = layers.find((l) => l.id === MAPLIBRE_LAYER_IDS.dotsHalo);
  const circle = layers.find((l) => l.id === MAPLIBRE_LAYER_IDS.dots);
  assert.equal(halo?.type, "circle");
  assert.equal(halo?.paint?.["circle-color"], CLUSTER_DOT_HALO_COLOR);
  assert.equal(halo?.paint?.["circle-stroke-width"], 0);
  assert.ok((halo?.paint?.["circle-blur"] as number) > 0);
  assert.equal(circle?.type, "circle");
  assert.equal(circle?.paint?.["circle-color"], CLUSTER_DOT_COLOR);
  assert.equal(CLUSTER_DOT_COLOR, "#a855f7");
  assert.equal(circle?.paint?.["circle-opacity"], PIN_DOT_FILL_OPACITY);
  assert.equal(PIN_DOT_FILL_OPACITY, 0.92);
  assert.equal(circle?.paint?.["circle-stroke-width"], 0);
  assert.equal(
    layers.some(
      (l) =>
        l.source === MAPLIBRE_SOURCE_IDS.dots &&
        l.type === "symbol" &&
        JSON.stringify(l.layout ?? {}).includes("point_count"),
    ),
    false,
  );
  const streetFade = streetHeatPaintOps(true).find(
    (op) => op.layer === MAPLIBRE_LAYER_IDS.dots && op.property === "circle-opacity",
  );
  const heatFade = sheetPaintOps("municipality", false).find(
    (op) => op.layer === MAPLIBRE_LAYER_IDS.dots && op.property === "circle-opacity",
  );
  const haloHeatFade = sheetPaintOps("municipality", false).find(
    (op) => op.layer === MAPLIBRE_LAYER_IDS.dotsHalo && op.property === "circle-opacity",
  );
  const haloStreetFade = streetHeatPaintOps(true).find(
    (op) => op.layer === MAPLIBRE_LAYER_IDS.dotsHalo && op.property === "circle-opacity",
  );
  const macroFade = streetHeatPaintOps(false).find(
    (op) => op.layer === MAPLIBRE_LAYER_IDS.dots && op.property === "circle-opacity",
  );
  assert.equal(streetFade?.value, 0);
  assert.equal(heatFade?.value, PIN_DOT_FILL_OPACITY);
  assert.equal(haloHeatFade?.value, CLUSTER_DOT_HALO_OPACITY);
  assert.equal(haloStreetFade?.value, 0);
  assert.equal(macroFade?.value, 0);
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
