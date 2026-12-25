import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bboxContains,
  bboxNearEdge,
  bboxOfView,
  mergePinReports,
  paddedBboxOfView,
  PIN_FETCH_LIMIT,
  PIN_FETCH_PAD,
  reportsInPaddedView,
} from "./mapViewportCache";

test("pin fetch limit matches the HTTP max so All time is not truncated below 30 days", () => {
  assert.equal(PIN_FETCH_LIMIT, 5000);
});

test("paddedBboxOfView expands symmetrically and covers the inner view", () => {
  const view = {
    latitude: 35.68,
    longitude: 139.76,
    latitudeDelta: 0.1,
    longitudeDelta: 0.1,
  };
  const inner = bboxOfView(view);
  const padded = paddedBboxOfView(view, PIN_FETCH_PAD);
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
  const padded = paddedBboxOfView(view, PIN_FETCH_PAD);
  const smallPan = bboxOfView({ ...view, latitude: 35.69 });
  const farPan = bboxOfView({ ...view, latitude: 35.8 });
  assert.equal(bboxContains(padded, smallPan), true);
  assert.equal(bboxContains(padded, farPan), false);
});

test("4× prefetch box is twice as wide and tall as the view", () => {
  const view = {
    latitude: 35.68,
    longitude: 139.76,
    latitudeDelta: 0.1,
    longitudeDelta: 0.08,
  };
  const inner = bboxOfView(view);
  const padded = paddedBboxOfView(view);
  assert.ok(Math.abs(padded[2] - padded[0] - (inner[2] - inner[0]) * 2) < 1e-9);
  assert.ok(Math.abs(padded[3] - padded[1] - (inner[3] - inner[1]) * 2) < 1e-9);
});

test("mergePinReports keeps already-visible ids while adding the new box", () => {
  const prev = [{ id: "a" }, { id: "b" }];
  const next = [{ id: "b" }, { id: "c" }];
  const merged = mergePinReports(prev, next);
  assert.deepEqual(
    merged.map((item) => item.id).sort(),
    ["a", "b", "c"],
  );
});

test("reportsInPaddedView keeps neighboring municipality pins outside the exact camera", () => {
  const view = {
    latitude: 35.788,
    longitude: 139.275,
    latitudeDelta: 0.08,
    longitudeDelta: 0.08,
  };
  const inView = { id: "ome", latitude: 35.788, longitude: 139.275 };
  const neighbor = { id: "hinode", latitude: 35.788, longitude: 139.275 + 0.07 };
  const far = { id: "far", latitude: 35.788, longitude: 139.275 + 0.2 };
  const shown = reportsInPaddedView([inView, neighbor, far], view);
  assert.deepEqual(
    shown.map((item) => item.id).sort(),
    ["hinode", "ome"],
  );
});

test("bboxNearEdge is false in the cached core and true near a side", () => {
  const view = {
    latitude: 35.68,
    longitude: 139.76,
    latitudeDelta: 0.1,
    longitudeDelta: 0.1,
  };
  const padded = paddedBboxOfView(view);
  assert.equal(bboxNearEdge(padded, bboxOfView(view)), false);
  const towardEdge = bboxOfView({ ...view, longitude: 139.76 + 0.04 });
  assert.equal(bboxContains(padded, towardEdge), true);
  assert.equal(bboxNearEdge(padded, towardEdge), true);
});
