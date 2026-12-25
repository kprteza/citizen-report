import { test } from "node:test";
import assert from "node:assert/strict";
import { InMemoryHeatCountRepository } from "./inMemoryHeatCountRepository.js";
import {
  areaCellsForReport,
  mergeHeatCells,
  utcDay,
} from "./areaRollups.js";

test("utcDay uses the UTC calendar date of an ISO timestamp", () => {
  assert.equal(utcDay("2026-12-25T01:30:00.000Z"), "2026-12-25");
  assert.equal(utcDay(new Date("2026-12-24T23:30:00.000Z")), "2026-12-24");
});

test("areaCellsForReport emits region, prefecture, and municipality", () => {
  assert.deepEqual(
    areaCellsForReport({
      macroRegionCode: "kanto",
      prefectureCode: "tokyo",
      municipalityLgCode: "131041",
    }),
    [
      { layer: "macro", areaCode: "kanto" },
      { layer: "prefecture", areaCode: "tokyo" },
      { layer: "municipality", areaCode: "131041" },
    ],
  );
});

test("mergeHeatCells sums overlapping areas and drops zeros", () => {
  const merged = mergeHeatCells(
    [
      { region_id: "tokyo", count: 2 },
      { region_id: "osaka", count: 1 },
    ],
    [{ region_id: "tokyo", count: 3 }],
    [{ region_id: "hokkaido", count: 0 }],
  );
  const byId = new Map(merged.map((cell) => [cell.regionId, cell.count]));
  assert.equal(byId.get("tokyo"), 5);
  assert.equal(byId.get("osaka"), 1);
  assert.equal(byId.has("hokkaido"), false);
});

test("in-memory heat counts honor observedAt when listing a time window", async () => {
  const heat = new InMemoryHeatCountRepository();
  await heat.increment(
    "prefecture",
    "tokyo",
    "illegal_garbage_dumping",
    1,
    "2026-12-01T12:00:00.000Z",
  );
  await heat.increment(
    "prefecture",
    "tokyo",
    "illegal_garbage_dumping",
    1,
    "2026-12-24T12:00:00.000Z",
  );
  await heat.increment("prefecture", "osaka", "noise_nuisance", 1, "2026-12-24T18:00:00.000Z");

  const all = await heat.list({ layer: "prefecture" });
  assert.equal(all.find((c) => c.regionId === "tokyo")?.count, 2);
  assert.equal(all.find((c) => c.regionId === "osaka")?.count, 1);

  const lastDay = await heat.list({
    layer: "prefecture",
    since: new Date("2026-12-24T00:00:00.000Z"),
  });
  assert.equal(lastDay.find((c) => c.regionId === "tokyo")?.count, 1);
  assert.equal(lastDay.find((c) => c.regionId === "osaka")?.count, 1);

  const garbage = await heat.list({
    layer: "prefecture",
    issueType: "illegal_garbage_dumping",
  });
  assert.equal(garbage.length, 1);
  assert.equal(garbage[0]?.regionId, "tokyo");
  assert.equal(garbage[0]?.count, 2);
});
