import { test } from "node:test";
import assert from "node:assert/strict";
import { municipalityDotsFromHeat } from "./municipalityDots";
import { getCity } from "./regions/cities";

test("every municipality with count > 0 gets its own overlay dot, including Hinode next to Ōme", () => {
  const hinode = getCity("133051");
  const ome = getCity("132055");
  assert.ok(hinode && ome);
  const dots = municipalityDotsFromHeat(
    [
      { id: "133051", layer: "municipality", count: 3 },
      { id: "132055", layer: "municipality", count: 12 },
      { id: "011011", layer: "municipality", count: 0 },
      { id: "hokkaido", layer: "macro", count: 40 },
    ],
    12,
  );
  const ids = dots.map((d) => d.id);
  assert.ok(ids.includes("muni-dot-133051"));
  assert.ok(ids.includes("muni-dot-132055"));
  assert.equal(dots.length, 2);
  const hinodeDot = dots.find((d) => d.id === "muni-dot-133051");
  const omeDot = dots.find((d) => d.id === "muni-dot-132055");
  assert.ok(hinodeDot && omeDot);
  assert.ok(Math.abs(hinodeDot.latitude - hinode.latitude) < 0.05);
  assert.ok(Math.abs(omeDot.latitude - ome.latitude) < 0.05);
  assert.ok(hinodeDot.longitude !== omeDot.longitude);
});
