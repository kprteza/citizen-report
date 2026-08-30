import { test } from "node:test";
import assert from "node:assert/strict";
import { historyToRecentSubmissions } from "./dedupeHistory";
import type { HistoryEntry } from "./types";

const base: HistoryEntry = {
  id: "1",
  issueType: "biker_gang",
  latitude: 35.6,
  longitude: 139.2,
  hasPhoto: false,
  observedAt: "2026-08-29T12:00:00Z",
  createdAt: "2026-08-29T12:00:00Z",
  status: "accepted",
  correlated: false,
};

test("historyToRecentSubmissions includes blocking statuses", () => {
  const recent = historyToRecentSubmissions([
    base,
    { ...base, id: "2", status: "duplicate_discarded" },
    { ...base, id: "3", status: "pending_sync" },
  ]);
  assert.equal(recent.length, 3);
});

test("historyToRecentSubmissions can exclude one entry", () => {
  const recent = historyToRecentSubmissions([base, { ...base, id: "2" }], "2");
  assert.equal(recent.length, 1);
  assert.equal(recent[0]?.issueType, "biker_gang");
});
