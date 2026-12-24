import { before, test } from "node:test";
import assert from "node:assert/strict";
import { areaLabelsForView, areaName } from "./areaLabels";
import { JAPAN_NATIONAL_VIEW } from "./japanMapLimits";
import { loadPrefectureBoundaries } from "../../regions/boundaries";

before(() => loadPrefectureBoundaries());

test("national labels are region names, not counts", () => {
  const labels = areaLabelsForView(JAPAN_NATIONAL_VIEW, "macro", "en", 412, 700);
  const names = labels.map((label) => label.text);
  assert.ok(names.includes("Hokkaido"));
  assert.ok(names.includes("Chubu"));
  assert.ok(names.includes("Shikoku"));
  assert.ok(labels.every((label) => !/\d/.test(label.text)));
});

test("Japanese locale uses Japanese region names", () => {
  const labels = areaLabelsForView(JAPAN_NATIONAL_VIEW, "macro", "ja", 900, 1200);
  assert.ok(labels.some((label) => label.text === "北海道"));
  assert.ok(labels.some((label) => label.text === "関東"));
});

test("pin zoom has no area labels", () => {
  const labels = areaLabelsForView(
    {
      latitude: 35.69,
      longitude: 139.69,
      latitudeDelta: 0.02,
      longitudeDelta: 0.02,
    },
    "pins",
    "en",
    412,
    700,
  );
  assert.deepEqual(labels, []);
});

test("a prefecture that fills the screen keeps its name when the anchor is off-screen", () => {
  const labels = areaLabelsForView(
    {
      latitude: 35.68,
      longitude: 139.7,
      latitudeDelta: 0.22,
      longitudeDelta: 0.14,
    },
    "prefecture",
    "ja",
    412,
    700,
  );
  assert.ok(labels.some((label) => label.text === "東京都"));
});

test("areaName follows the heat tier and locale", () => {
  assert.equal(areaName("macro", "kanto", "en"), "Kanto");
  assert.equal(areaName("macro", "kanto", "ja"), "関東");
  assert.equal(areaName("prefecture", "tokyo", "ja"), "東京都");
});
