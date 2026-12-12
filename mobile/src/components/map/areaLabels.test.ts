import { test } from "node:test";
import assert from "node:assert/strict";
import { areaLabelsForView, areaName } from "./areaLabels";
import { JAPAN_NATIONAL_VIEW } from "./japanMapLimits";

test("national labels are region names, not counts", () => {
  const labels = areaLabelsForView(JAPAN_NATIONAL_VIEW, "macro", "en", 412, 700);
  assert.ok(labels.length >= 1);
  assert.ok(labels.length < 9);
  assert.ok(labels.every((label) => !/\d/.test(label.text)));
  assert.equal(labels[0]?.text, "Hokkaido");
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

test("areaName follows the heat tier and locale", () => {
  assert.equal(areaName("macro", "kanto", "en"), "Kanto");
  assert.equal(areaName("macro", "kanto", "ja"), "関東");
  assert.equal(areaName("prefecture", "tokyo", "ja"), "東京都");
});
