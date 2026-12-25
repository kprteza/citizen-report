import { test } from "node:test";
import assert from "node:assert/strict";
import {
  JAPAN_FIT_INSETS,
  JAPAN_MIN_FILL,
  MAPLIBRE_WORLD_PX,
  japanFillRatios,
  japanFillZoom,
  japanFillZoomSource,
  japanFitCamera,
  japanFitCenter,
  japanFrameBounds,
  japanMaxBounds,
  japanPointToScreen,
  japanUsableSize,
} from "./lock.js";

function assertEighty(width: number, height: number) {
  const zoom = japanFillZoom(width, height);
  const { widthRatio, heightRatio } = japanFillRatios(width, height, zoom);
  const larger = Math.max(widthRatio, heightRatio);
  assert.ok(Number.isFinite(zoom), `${width}x${height} zoom`);
  assert.ok(Math.abs(larger - JAPAN_MIN_FILL) < 1e-9, `${width}x${height} larger ratio ${larger}`);
  assert.ok(zoom % 1 !== 0 || larger === JAPAN_MIN_FILL);
}

test("min zoom keeps Japan at 80% of the usable viewport (inside chips/legend)", () => {
  for (const [width, height] of [
    [412, 915],
    [360, 800],
    [1440, 900],
  ] as const) {
    assertEighty(width, height);
    const zoom = japanFillZoom(width, height);
    const looser = japanFillRatios(width, height, zoom - 0.05);
    assert.ok(
      Math.max(looser.widthRatio, looser.heightRatio) < JAPAN_MIN_FILL,
      `${width}x${height} zooming out further drops both axes under 80%`,
    );
  }
});

test("portrait phones are limited by Japan's width, a wide desktop by its height", () => {
  const phone = japanFillRatios(412, 915, japanFillZoom(412, 915));
  const small = japanFillRatios(360, 800, japanFillZoom(360, 800));
  const desk = japanFillRatios(1440, 900, japanFillZoom(1440, 900));
  assert.ok(phone.widthRatio > phone.heightRatio);
  assert.ok(small.widthRatio > small.heightRatio);
  assert.ok(desk.heightRatio > desk.widthRatio);
  assert.notEqual(
    Math.round(japanFillZoom(412, 915) * 1000),
    Math.round(japanFillZoom(360, 800) * 1000),
  );
});

test("the opening center is inside the Japan frame that includes Okinawa", () => {
  const center = japanFitCenter();
  assert.ok(center.latitude > 24 && center.latitude < 45.6);
  assert.ok(center.longitude > 122.9 && center.longitude < 145.9);
});

test("frame bounds contain the 80% view and still include Okinawa", () => {
  const [[south, west], [north, east]] = japanFrameBounds(412, 915);
  assert.ok(south < 24);
  assert.ok(north > 45.6);
  assert.ok(west < 122.9);
  assert.ok(east > 145.9);
  const wide = japanFrameBounds(1440, 900);
  assert.ok(wide[0][1] < west);
});

test("the WebView frame bounds match japanFrameBounds", () => {
  const fn = new Function(
    `${japanFillZoomSource()}; return crJapanFrameBounds;`,
  ) as () => (width: number, height: number) => [[number, number], [number, number]];
  const bounds = fn();
  for (const [width, height] of [
    [412, 915],
    [360, 800],
    [1440, 900],
  ] as const) {
    const fromScript = bounds(width, height);
    const fromModule = japanFrameBounds(width, height, MAPLIBRE_WORLD_PX);
    assert.ok(Math.abs(fromScript[0][0] - fromModule[0][0]) < 1e-6);
    assert.ok(Math.abs(fromScript[1][1] - fromModule[1][1]) < 1e-6);
  }
});

test("the WebView zoom script matches the module at the three viewports", () => {
  const fn = new Function(`${japanFillZoomSource()}; return crJapanFillZoom;`) as () => (
    width: number,
    height: number,
  ) => number;
  const zoom = fn();
  for (const [width, height] of [
    [412, 915],
    [360, 800],
    [1440, 900],
  ] as const) {
    assert.ok(
      Math.abs(zoom(width, height) - japanFillZoom(width, height, JAPAN_MIN_FILL, MAPLIBRE_WORLD_PX)) <
        1e-9,
    );
  }
});

test("Hokkaido through Okinawa sit inside the chip/legend hole on phone and desktop", () => {
  const points = [
    { name: "Hokkaido", lat: 45.4, lng: 141.35 },
    { name: "Nemuro", lat: 43.33, lng: 145.58 },
    { name: "Cape Nosappu", lat: 43.385, lng: 145.817 },
    { name: "Yonaguni", lat: 24.45, lng: 123.01 },
    { name: "Okinawa", lat: 26.21, lng: 127.68 },
    { name: "Kyushu", lat: 31.56, lng: 130.56 },
  ];
  for (const [width, height] of [
    [412, 915],
    [1440, 900],
  ] as const) {
    const inner = {
      left: JAPAN_FIT_INSETS.left,
      right: width - JAPAN_FIT_INSETS.right,
      top: JAPAN_FIT_INSETS.top,
      bottom: height - JAPAN_FIT_INSETS.bottom,
    };
    for (const p of points) {
      const { x, y } = japanPointToScreen(p.lat, p.lng, width, height);
      assert.ok(
        x >= inner.left && x <= inner.right && y >= inner.top && y <= inner.bottom,
        `${p.name} at ${width}x${height} is ${x.toFixed(1)},${y.toFixed(1)} outside insets`,
      );
    }
    const cam = japanFitCamera(width, height);
    const usable = japanUsableSize(width, height);
    assert.ok(cam.zoom === japanFillZoom(width, height));
    assert.equal(JAPAN_FIT_INSETS.left, 16);
    assert.equal(JAPAN_FIT_INSETS.right, 16);
    assert.ok(usable.width < width && usable.height < height);
  }
});

test("MapLibre national camera keeps Nemuro and Yonaguni on a portrait phone", () => {
  const width = 412;
  const height = 915;
  for (const p of [
    { name: "Yonaguni", lat: 24.45, lng: 123.01 },
    { name: "Cape Nosappu", lat: 43.385, lng: 145.817 },
    { name: "Wakkanai", lat: 45.415, lng: 141.673 },
    { name: "Nemuro", lat: 43.33, lng: 145.58 },
  ] as const) {
    const { x, y } = japanPointToScreen(p.lat, p.lng, width, height, MAPLIBRE_WORLD_PX);
    assert.ok(
      x >= JAPAN_FIT_INSETS.left && x <= width - JAPAN_FIT_INSETS.right && y >= 0 && y <= height,
      `${p.name} at MapLibre camera is ${x.toFixed(1)},${y.toFixed(1)}`,
    );
  }
});

test("the WebView camera script matches japanFitCamera", () => {
  const fn = new Function(`${japanFillZoomSource()}; return crJapanCamera;`) as () => (
    width: number,
    height: number,
  ) => { center: [number, number]; zoom: number };
  const camera = fn();
  for (const [width, height] of [
    [412, 915],
    [1440, 900],
  ] as const) {
    const fromScript = camera(width, height);
    const fromModule = japanFitCamera(width, height, MAPLIBRE_WORLD_PX);
    assert.ok(Math.abs(fromScript.zoom - fromModule.zoom) < 1e-9);
    assert.ok(Math.abs(fromScript.center[0] - fromModule.center.longitude) < 1e-6);
    assert.ok(Math.abs(fromScript.center[1] - fromModule.center.latitude) < 1e-6);
  }
});

test("pan bounds include Okinawa and a small margin, not the rest of Asia", () => {
  const [[south, west], [north, east]] = japanMaxBounds();
  assert.ok(south < 24);
  assert.ok(south > 20);
  assert.ok(west < 122);
  assert.ok(west > 115);
  assert.ok(north > 46);
  assert.ok(north < 50);
  assert.ok(east > 154);
  assert.ok(east < 160);
});
