import { test } from "node:test";
import assert from "node:assert/strict";
import { bboxContains, bboxOfView, paddedBboxOfView } from "./mapViewportCache";

test("paddedBboxOfView expands symmetrically and covers the inner view", () => {
  const view = {
    latitude: 35.68,
    longitude: 139.76,
    latitudeDelta: 0.1,
    longitudeDelta: 0.1,
  };
  const inner = bboxOfView(view);
  const padded = paddedBboxOfView(view, 1.6);
  assert.equal(bboxContains(padded, inner), true);
  assert.ok(padded[2] - padded[0] > inner[2] - inner[0]);
});

test("bboxContains detects pan outside padded region", () => {
  const view = {
    latitude: 35.68,
    longitude: 139.76,
    latitudeDelta: 0.1,
    longitudeDelta: 0.1,
  };
  const padded = paddedBboxOfView(view, 1.6);
  const smallPan = bboxOfView({ ...view, latitude: 35.69 });
  const farPan = bboxOfView({ ...view, latitude: 35.8 });
  assert.equal(bboxContains(padded, smallPan), true);
  assert.equal(bboxContains(padded, farPan), false);
});
