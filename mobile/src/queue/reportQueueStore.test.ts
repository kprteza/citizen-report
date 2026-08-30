import { test } from "node:test";
import assert from "node:assert/strict";
import { parseQueue } from "./types";

const item = {
  id: "q1",
  historyEntryId: "h1",
  issueType: "bear_sighting" as const,
  latitude: 35.1,
  longitude: 139.2,
  observedAt: "2026-08-29T12:00:00Z",
  queuedAt: "2026-08-29T12:01:00Z",
};

test("parseQueue returns empty for null", () => {
  assert.deepEqual(parseQueue(null), []);
});

test("parseQueue rejects invalid items", () => {
  assert.deepEqual(parseQueue(JSON.stringify([{ id: "x" }])), []);
});

test("parseQueue round-trips valid queue", () => {
  assert.deepEqual(parseQueue(JSON.stringify([item])), [item]);
});

test("parseQueue keeps observedAt for correlation", () => {
  const parsed = parseQueue(JSON.stringify([{ ...item, note: "bear" }]));
  assert.equal(parsed[0]?.observedAt, item.observedAt);
  assert.equal(parsed[0]?.note, "bear");
});
