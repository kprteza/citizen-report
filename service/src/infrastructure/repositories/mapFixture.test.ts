import { test } from "node:test";
import assert from "node:assert/strict";
import { ISSUE_TYPES } from "../../domain/issueType.js";
import {
  buildMapFixtureReports,
  countFixtureByRegion,
  sumCounts,
} from "./mapFixture.js";
import { assertSeedingAllowed } from "./seedGuard.js";

const NOW = new Date("2026-06-15T00:00:00.000Z");

test("map fixture is stable, covers every issue type, and mixes dense and sparse places", () => {
  const reports = buildMapFixtureReports(NOW);
  assert.ok(reports.length > 150);
  assert.equal(new Set(reports.map((r) => r.id)).size, reports.length);
  assert.deepEqual(
    buildMapFixtureReports(NOW).map((r) => r.id),
    reports.map((r) => r.id),
  );
  for (const issueType of ISSUE_TYPES) {
    assert.ok(
      reports.some((r) => r.issueType === issueType),
      `missing ${issueType}`,
    );
  }
  const shinjuku = reports.filter(
    (r) => r.latitude > 35.67 && r.latitude < 35.72 && r.longitude > 139.68 && r.longitude < 139.73,
  );
  const kushiro = reports.filter(
    (r) => r.latitude > 42.9 && r.latitude < 43.1 && r.longitude > 144.3 && r.longitude < 144.5,
  );
  assert.ok(shinjuku.length > 20);
  assert.ok(kushiro.length > 0 && kushiro.length < 4);
  assert.ok(shinjuku.length > kushiro.length * 5);
});

test("fixture heat totals match across zoom tiers and shrink as the time window shrinks", () => {
  const reports = buildMapFixtureReports(NOW);
  const macro = countFixtureByRegion(reports, "macro");
  const prefecture = countFixtureByRegion(reports, "prefecture");
  const municipality = countFixtureByRegion(reports, "municipality");
  assert.equal(sumCounts(macro), reports.length);
  assert.equal(sumCounts(prefecture), reports.length);
  assert.equal(sumCounts(municipality), reports.length);

  const since = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);
  const day = sumCounts(countFixtureByRegion(reports, "prefecture", { since: since(24) }));
  const week = sumCounts(countFixtureByRegion(reports, "prefecture", { since: since(24 * 7) }));
  const month = sumCounts(countFixtureByRegion(reports, "prefecture", { since: since(24 * 30) }));
  const year = sumCounts(countFixtureByRegion(reports, "prefecture", { since: since(24 * 365) }));
  assert.ok(day > 0);
  assert.ok(day < week);
  assert.ok(week < month);
  assert.ok(month < year);
  assert.ok(year < reports.length);

  for (const issueType of ISSUE_TYPES) {
    const counts = countFixtureByRegion(reports, "macro", { issueType });
    assert.ok(sumCounts(counts) > 0, issueType);
  }

  const tokyoAll = countFixtureByRegion(reports, "prefecture").get("tokyo") ?? 0;
  const tokyoDay =
    countFixtureByRegion(reports, "prefecture", { since: since(24) }).get("tokyo") ?? 0;
  const tokyoGarbage =
    countFixtureByRegion(reports, "prefecture", {
      issueType: "illegal_garbage_dumping",
    }).get("tokyo") ?? 0;
  assert.ok(tokyoAll > tokyoDay);
  assert.ok(tokyoDay > 0);
  assert.ok(tokyoGarbage > 0);
  assert.ok(tokyoGarbage < tokyoAll);
});

test("seeding is refused in production", () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    assert.throws(() => assertSeedingAllowed(), /production/);
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
});
