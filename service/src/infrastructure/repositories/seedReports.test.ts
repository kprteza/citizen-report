import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSeedReports, isValidSeedReport } from "./seedReports.js";

test("buildSeedReports returns Japan sample data with valid issue types", () => {
  const reports = buildSeedReports(new Date("2026-08-30T12:00:00.000Z"));
  assert.ok(reports.length >= 15);
  assert.ok(reports.every(isValidSeedReport));
  const ome = reports.filter(
    (r) => r.latitude > 35.78 && r.latitude < 35.8 && r.longitude > 139.28 && r.longitude < 139.31,
  );
  assert.ok(ome.length >= 3, "expected an Ōme cluster for map testing");
});
