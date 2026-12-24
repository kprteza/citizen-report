import { test } from "node:test";
import assert from "node:assert/strict";
import {
  JAPAN_MIN_FILL,
  japanFillRatios,
  japanFillZoom,
  japanFillZoomSource,
  japanFitCenter,
  japanFrameBounds,
  japanMaxBounds,
} from "./lock.js";

function assertEighty(width: number, height: number) {
  const zoom = japanFillZoom(width, height);
  const { widthRatio, heightRatio } = japanFillRatios(width, height, zoom);
  const larger = Math.max(widthRatio, heightRatio);
  assert.ok(Number.isFinite(zoom), `${width}x${height} zoom`);
  assert.ok(Math.abs(larger - JAPAN_MIN_FILL) < 1e-9, `${width}x${height} larger ratio ${larger}`);
  assert.ok(zoom % 1 !== 0 || larger === JAPAN_MIN_FILL);
}

test("min zoom keeps Japan at 80% of the larger viewport axis", () => {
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
  assert.ok(center.latitude > 24 && center.latitude < 45.65);
  assert.ok(center.longitude > 122.93 && center.longitude < 145.82);
});

test("frame bounds contain the 80% view and still include Okinawa", () => {
  const [[south, west], [north, east]] = japanFrameBounds(412, 915);
  assert.ok(south < 24);
  assert.ok(north > 45.65);
  assert.ok(west < 122.93);
  assert.ok(east > 145.82);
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
    const fromModule = japanFrameBounds(width, height);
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
    assert.ok(Math.abs(zoom(width, height) - japanFillZoom(width, height)) < 1e-9);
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
