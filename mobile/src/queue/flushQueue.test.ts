import { test } from "node:test";
import assert from "node:assert/strict";
import { flushReportQueue, isNetworkError, NetworkError } from "./flushQueue";
import type { QueuedReport } from "./types";

test("NetworkError is detected", () => {
  assert.equal(isNetworkError(new NetworkError()), true);
});

test("TypeError is treated as network error", () => {
  assert.equal(isNetworkError(new TypeError("Failed to fetch")), true);
});

test("generic errors are not network errors", () => {
  assert.equal(isNetworkError(new Error("bad request")), false);
});

test("flushReportQueue sends original observedAt and removes on success", async () => {
  const observedAt = "2026-08-29T10:00:00Z";
  let removed: string | null = null;
  let sentObservedAt: string | undefined;

  const items: QueuedReport[] = [
    {
      id: "q1",
      historyEntryId: "h1",
      issueType: "noise_nuisance",
      latitude: 35,
      longitude: 139,
      observedAt,
      queuedAt: "2026-08-29T12:00:00Z",
    },
  ];

  const result = await flushReportQueue(
    { baseUrl: "https://api.test", token: "t", deviceId: "d" },
    {
      store: {
        all: async () => items,
        remove: async (id: string) => {
          removed = id;
          return [];
        },
        add: async () => [],
        clear: async () => {},
      },
      submit: async (_config, req) => {
        sentObservedAt = req.observedAt;
        return { status: "accepted", httpStatus: 201, correlation: { correlated: false } };
      },
    },
  );

  assert.equal(result.synced.length, 1);
  assert.equal(sentObservedAt, observedAt);
  assert.equal(removed, "q1");
});

test("flushReportQueue stops on network error", async () => {
  let attempts = 0;
  await flushReportQueue(
    { baseUrl: "https://api.test", token: "t", deviceId: "d" },
    {
      store: {
        all: async () => [
          {
            id: "q1",
            historyEntryId: "h1",
            issueType: "accident",
            latitude: 1,
            longitude: 2,
            observedAt: "2026-08-29T10:00:00Z",
            queuedAt: "2026-08-29T12:00:00Z",
          },
          {
            id: "q2",
            historyEntryId: "h2",
            issueType: "accident",
            latitude: 3,
            longitude: 4,
            observedAt: "2026-08-29T11:00:00Z",
            queuedAt: "2026-08-29T12:01:00Z",
          },
        ],
        remove: async () => [],
        add: async () => [],
        clear: async () => {},
      },
      submit: async () => {
        attempts++;
        throw new NetworkError();
      },
    },
  );
  assert.equal(attempts, 1);
});

test("flushReportQueue skips client duplicates without calling the API", async () => {
  let submitCalls = 0;
  const now = Date.now();
  const observedAt = new Date(now - 5 * 60 * 1000).toISOString();
  const observedAt2 = new Date(now - 3 * 60 * 1000).toISOString();

  const items: QueuedReport[] = [
    {
      id: "q2",
      historyEntryId: "h2",
      issueType: "noise_nuisance",
      latitude: 35,
      longitude: 139,
      observedAt: observedAt2,
      queuedAt: new Date(now - 60_000).toISOString(),
    },
    {
      id: "q1",
      historyEntryId: "h1",
      issueType: "noise_nuisance",
      latitude: 35,
      longitude: 139,
      observedAt,
      queuedAt: new Date(now - 120_000).toISOString(),
    },
  ];

  const result = await flushReportQueue(
    { baseUrl: "https://api.test", token: "t", deviceId: "d" },
    {
      store: {
        all: async () => items,
        remove: async () => [],
        add: async () => [],
        clear: async () => {},
      },
      submit: async () => {
        submitCalls++;
        return { status: "accepted", httpStatus: 201, correlation: { correlated: false } };
      },
      getRecentSubmissions: () => [],
    },
  );

  assert.equal(submitCalls, 1);
  assert.equal(result.synced.length, 2);
  assert.equal(result.synced[0]?.status, "accepted");
  assert.equal(result.synced[1]?.status, "duplicate_discarded");
  assert.equal(result.synced[1]?.clientDuplicate, true);
});
