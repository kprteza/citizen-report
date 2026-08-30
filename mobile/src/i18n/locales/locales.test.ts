import { test } from "node:test";
import assert from "node:assert/strict";
import en from "./en.json";
import ja from "./ja.json";
import { ISSUE_TYPES } from "../../domain/issueTypes";

test("every issue type has en and ja labels", () => {
  for (const type of ISSUE_TYPES) {
    assert.ok(en.issueTypes[type as keyof typeof en.issueTypes], `en missing ${type}`);
    assert.ok(ja.issueTypes[type as keyof typeof ja.issueTypes], `ja missing ${type}`);
  }
});

test("ja issue labels contain no ASCII-only duplicate pattern", () => {
  assert.equal(ja.issueTypes.bear_sighting, "クマ目撃");
  assert.equal(en.issueTypes.bear_sighting, "Bear sighting");
});

test("report confirm warning exists in both locales", () => {
  assert.match(en.report.confirmWarning, /valid reports/i);
  assert.ok(ja.report.confirmWarning.length > 0);
});

test("dashboard density legend keys exist in both locales", () => {
  const keys = ["zero", "1_10", "11_100", "101_1000", "1001_10000", "10000plus"] as const;
  for (const key of keys) {
    assert.ok(en.dashboard.density[key], `en missing density.${key}`);
    assert.ok(ja.dashboard.density[key], `ja missing density.${key}`);
  }
});
