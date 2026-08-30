import { test } from "node:test";
import assert from "node:assert/strict";
import { shouldPostSuspected, shouldPostCorrelationReply } from "./postingPolicy.js";
import type { Report } from "./report.js";

function report(overrides: Partial<Report> = {}): Report {
  return {
    id: "r1",
    deviceId: "d1",
    issueType: "bear_sighting",
    latitude: 35.68,
    longitude: 139.76,
    note: null,
    photoKey: null,
    observedAt: "2026-08-29T12:00:00Z",
    createdAt: "2026-08-29T12:00:00Z",
    country: "JP",
    isCorrelated: false,
    ...overrides,
  };
}

test("bear first report triggers suspected post", () => {
  assert.equal(shouldPostSuspected(report(), 0), true);
  assert.equal(shouldPostSuspected(report(), 1), false);
});

test("accident posts suspected only with photo on first report", () => {
  assert.equal(shouldPostSuspected(report({ issueType: "accident" }), 0), false);
  assert.equal(
    shouldPostSuspected(report({ issueType: "accident", photoKey: "p1" }), 0),
    true,
  );
});

test("bear correlation reply once", () => {
  const origin = report({ socialPostId: "99", socialFollowUpPosted: false });
  assert.equal(shouldPostCorrelationReply(report(), 2, origin), true);
  assert.equal(shouldPostCorrelationReply(report(), 2, { ...origin, socialFollowUpPosted: true }), false);
});
