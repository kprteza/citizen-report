import { before, test } from "node:test";
import assert from "node:assert/strict";
import {
  areaLabelsForView,
  areaName,
  countsByAreaId,
  LABEL_COLLISION_GAP,
  LABEL_COLLISION_PAD,
} from "./areaLabels";
import { JAPAN_NATIONAL_VIEW } from "./japanMapLimits";
import {
  loadMunicipalitiesForPrefectures,
  loadPrefectureBoundaries,
} from "../../regions/boundaries";
import type { MapRegionView } from "./types";

before(() =>
  Promise.all([loadPrefectureBoundaries(), loadMunicipalitiesForPrefectures(["tokyo"])]),
);

function screenBox(
  label: { latitude: number; longitude: number; text: string; fontSize: number },
  view: MapRegionView,
  width: number,
  height: number,
) {
  const west = view.longitude - view.longitudeDelta / 2;
  const north = view.latitude + view.latitudeDelta / 2;
  const x = ((label.longitude - west) / view.longitudeDelta) * width;
  const y = ((north - label.latitude) / view.latitudeDelta) * height;
  let textW = 0;
  for (const ch of label.text)
    textW += ch.charCodeAt(0) > 255 ? label.fontSize : label.fontSize * 0.56;
  return {
    x: x - textW / 2 - LABEL_COLLISION_PAD,
    y: y - label.fontSize / 2 - LABEL_COLLISION_PAD,
    w: textW + LABEL_COLLISION_PAD * 2,
    h: label.fontSize + LABEL_COLLISION_PAD * 2,
  };
}

function boxesOverlap(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
  gap: number,
) {
  return (
    a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y
  );
}

test("national labels are region names, not counts", () => {
  const labels = areaLabelsForView(JAPAN_NATIONAL_VIEW, "macro", "en", 412, 700);
  const names = labels.map((label) => label.text);
  assert.ok(names.includes("Hokkaido"));
  assert.ok(names.includes("Chubu"));
  assert.ok(names.length >= 4);
  assert.ok(names.length <= 8);
  assert.ok(labels.every((label) => !/\d/.test(label.text)));
});

test("Japanese locale uses Japanese region names", () => {
  const labels = areaLabelsForView(JAPAN_NATIONAL_VIEW, "macro", "ja", 900, 1200);
  assert.ok(labels.some((label) => label.text === "北海道"));
  assert.ok(labels.some((label) => label.text === "沖縄" || label.text === "九州" || label.text === "関東"));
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

test("national titles keep a generous gap and skip the tiny islands", () => {
  const view = JAPAN_NATIONAL_VIEW;
  const labels = areaLabelsForView(view, "macro", "en", 412, 915);
  assert.ok(labels.some((label) => label.text === "Hokkaido"));
  assert.ok(labels.every((label) => label.text !== "Okinawa"));
  for (let i = 0; i < labels.length; i++) {
    const a = screenBox(labels[i]!, view, 412, 915);
    for (let j = i + 1; j < labels.length; j++) {
      const b = screenBox(labels[j]!, view, 412, 915);
      assert.equal(
        boxesOverlap(a, b, LABEL_COLLISION_GAP),
        false,
        `${labels[i]!.text} overlaps ${labels[j]!.text}`,
      );
    }
  }
});

test("Kanto prefecture zoom names prefectures, not the region", () => {
  const view = {
    latitude: 36.05,
    longitude: 139.75,
    latitudeDelta: 2.4,
    longitudeDelta: 1.7,
  };
  const labels = areaLabelsForView(view, "prefecture", "en", 412, 915);
  assert.ok(labels.length >= 2);
  assert.ok(labels.every((label) => label.text !== "Kanto"));
  assert.ok(labels.some((label) => /Tokyo|Saitama|Chiba|Kanagawa|Ibaraki/.test(label.text)));
});

test("municipality zoom keeps a few large city names, not a crowd", () => {
  const view = {
    latitude: 35.68,
    longitude: 139.7,
    latitudeDelta: 0.28,
    longitudeDelta: 0.22,
  };
  const labels = areaLabelsForView(view, "municipality", "ja", 412, 915);
  assert.ok(labels.length >= 1);
  assert.ok(labels.length <= 12);
  const counts = countsByAreaId(labels.map((label) => ({ id: label.id, count: 1 })));
  const boosted = areaLabelsForView(view, "municipality", "ja", 412, 915, counts);
  assert.ok(boosted.length >= 1);
});
