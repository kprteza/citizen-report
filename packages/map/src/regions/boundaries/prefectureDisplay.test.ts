import { before, test } from "node:test";
import assert from "node:assert/strict";
import { loadPrefectureBoundaries } from "./prefectureLoad";
import {
  japanLandFillRings,
  prefectureBorderLineRings,
  prefectureFillEntries,
} from "./prefectureDisplay";

before(() => loadPrefectureBoundaries());

test("prefecture display bundle has fill and line LODs", () => {
  const fills = prefectureFillEntries("national");
  assert.ok(fills.length >= 47);
  const lines = prefectureBorderLineRings("national");
  assert.ok(lines.length > 50);
  assert.ok(lines.length < 4000);
  const nationalVerts = lines.reduce((n, ring) => n + ring.length, 0);
  const detailVerts = prefectureBorderLineRings("detail").reduce((n, ring) => n + ring.length, 0);
  assert.ok(nationalVerts > 200);
  assert.ok(detailVerts > 200);
  const first = lines[0];
  assert.ok(first && first.length >= 2);
});

test("bundled Japan land rings cover the islands without waiting on heat LOD", () => {
  const rings = japanLandFillRings();
  assert.ok(rings.length >= 9);
  let pts = 0;
  for (const ring of rings) {
    assert.ok(ring.length >= 3);
    pts += ring.length;
  }
  assert.ok(pts > 1000);
});

test("detail tier reuses full prefecture rings and has border lines", () => {
  const fills = prefectureFillEntries("detail");
  assert.equal(fills.length, 47);
  const lines = prefectureBorderLineRings("detail");
  assert.ok(lines.length > 100);
});
