import { test } from "node:test";
import assert from "node:assert/strict";
import { japanMaxBounds, minZoomBelowJapanFit, ZOOM_OUT_STEPS_PAST_JAPAN } from "./lock.js";

test("min zoom is two steps below the Japan-fit zoom for this screen", () => {
  assert.equal(ZOOM_OUT_STEPS_PAST_JAPAN, 2);
  assert.equal(minZoomBelowJapanFit(6.4), 4.4);
  assert.equal(minZoomBelowJapanFit(3), 1);
  assert.equal(minZoomBelowJapanFit(Number.NaN), 2);
});

test("min zoom does not exceed the pan bounds, or the map rubber-bands", () => {
  assert.equal(minZoomBelowJapanFit(6, 5), 5);
  assert.equal(minZoomBelowJapanFit(6, 3), 4);
  assert.equal(minZoomBelowJapanFit(6, Number.NaN), 4);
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
