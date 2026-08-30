import { test } from "node:test";
import assert from "node:assert/strict";
import { nearestCity, formatCityRegionName, savedRegionLabel, JAPAN_CITIES } from "./cities";

test("nearestCity finds Ōme when near its coordinates", () => {
  const city = nearestCity({ latitude: 35.787, longitude: 139.258 });
  assert.equal(city?.nameJa, "青梅市");
});

test("savedRegionLabel uses English labels when locale is en", () => {
  const city = JAPAN_CITIES.find((c) => c.code === "132055");
  assert.ok(city);
  const label = savedRegionLabel(
    {
      name: "stored",
      latitude: city!.latitude,
      longitude: city!.longitude,
      cityCode: city!.code,
      prefectureCode: city!.prefectureCode,
    },
    "en",
  );
  assert.ok(label.includes("Ōme"));
});

test("savedRegionLabel uses Japanese labels when locale is ja", () => {
  const city = JAPAN_CITIES.find((c) => c.code === "132055");
  assert.ok(city);
  const label = savedRegionLabel(
    {
      name: "stored",
      latitude: city!.latitude,
      longitude: city!.longitude,
      cityCode: city!.code,
      prefectureCode: city!.prefectureCode,
    },
    "ja",
  );
  assert.match(label, /青梅市/);
});

test("formatCityRegionName uses English labels when locale is en", () => {
  const city = nearestCity({ latitude: 35.787, longitude: 139.258 });
  assert.ok(city);
  const label = formatCityRegionName(city!, "en");
  assert.ok(label.includes("Ōme"));
  assert.ok(label.includes("T"));
});

test("Japan has full municipality catalog", () => {
  assert.ok(JAPAN_CITIES.length >= 1900);
});

test("formatCityRegionName uses Japanese labels when locale is ja", () => {
  const city = nearestCity({ latitude: 35.787, longitude: 139.258 });
  assert.ok(city);
  assert.match(formatCityRegionName(city!, "ja"), /青梅市/);
});
