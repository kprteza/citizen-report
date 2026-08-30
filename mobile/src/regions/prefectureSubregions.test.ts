import { test } from "node:test";
import assert from "node:assert/strict";
import {
  citiesForSubregion,
  cityGroupsForPrefecture,
  citySubregionCode,
  hasPrefectureSubregions,
} from "./prefectureSubregions";
import { getCity } from "./cities";

test("Tokyo has subregion step", () => {
  assert.equal(hasPrefectureSubregions("tokyo"), true);
  assert.equal(hasPrefectureSubregions("osaka"), false);
});

test("Tokyo municipalities map to official island groupings", () => {
  assert.equal(citySubregionCode(getCity("131041")!), "tokyo-main");
  assert.equal(citySubregionCode(getCity("132055")!), "tokyo-main");
  assert.equal(citySubregionCode(getCity("133612")!), "izu-north");
  assert.equal(citySubregionCode(getCity("133817")!), "izu-south");
  assert.equal(citySubregionCode(getCity("134210")!), "ogasawara");
});

test("citiesForSubregion returns only municipalities in that area", () => {
  const north = citiesForSubregion("tokyo", "izu-north");
  assert.equal(north.length, 4);
  assert.ok(north.every((c) => c.nameJa.includes("島") || c.nameJa.includes("大島")));
  const main = citiesForSubregion("tokyo", "tokyo-main");
  assert.equal(main.length, 53);
});

test("cityGroupsForPrefecture returns ordered sections for Tokyo", () => {
  const groups = cityGroupsForPrefecture("tokyo");
  assert.equal(groups.length, 4);
  assert.deepEqual(
    groups.map((g) => g.subregionCode),
    ["tokyo-main", "izu-north", "izu-south", "ogasawara"],
  );
  assert.equal(
    groups.reduce((sum, g) => sum + g.cities.length, 0),
    62,
  );
});

test("cityGroupsForPrefecture returns a single group for other prefectures", () => {
  const groups = cityGroupsForPrefecture("osaka");
  assert.equal(groups.length, 1);
  assert.equal(groups[0]?.subregionCode, "main");
  assert.ok((groups[0]?.cities.length ?? 0) > 0);
});
