import { test } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import {
  PostgresReportRepository,
  ensureSchema,
} from "./postgresReportRepository.js";
import type { Report } from "../../domain/report.js";

const RUN = process.env.RUN_DB_TESTS === "1";
const CONNECTION =
  process.env.DATABASE_URL ??
  "postgres://citizen:citizen@127.0.0.1:5432/citizen_report";

function report(overrides: Partial<Report> = {}): Report {
  return {
    id: `it-${Math.random().toString(36).slice(2)}`,
    deviceId: "device-A",
    issueType: "biker_gang",
    latitude: 35.6812,
    longitude: 139.7671,
    note: null,
    photoKey: null,
    observedAt: "2026-08-29T12:00:00.000Z",
    createdAt: "2026-08-29T12:00:00.000Z",
    country: "JP",
    isCorrelated: false,
    ...overrides,
  };
}

test("saves and reads back a report", async (t) => {
  if (!RUN) {
    t.skip("set RUN_DB_TESTS=1 to check Postgres reports");
    return;
  }
  const pool = new pg.Pool({ connectionString: CONNECTION });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await ensureSchema(client);
    const repo = new PostgresReportRepository(client);
    const r = report({ note: "near the crossing", photoKey: "img-1" });
    await repo.save(r);
    const fetched = await repo.getById(r.id);
    assert.ok(fetched);
    assert.equal(fetched!.id, r.id);
    assert.equal(fetched!.note, "near the crossing");
    assert.equal(fetched!.photoKey, "img-1");
    assert.equal(fetched!.createdAt, "2026-08-29T12:00:00.000Z");
  } finally {
    await client.query("ROLLBACK");
    client.release();
    await pool.end();
  }
});

test("findCandidates filters by type, time window and bounding box", async (t) => {
  if (!RUN) {
    t.skip("set RUN_DB_TESTS=1 to check Postgres reports");
    return;
  }
  const pool = new pg.Pool({ connectionString: CONNECTION });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await ensureSchema(client);
    const repo = new PostgresReportRepository(client);
    const center = { latitude: 35.6812, longitude: 139.7671 };
    const near = report({
      id: `it-near-${Math.random().toString(36).slice(2)}`,
      latitude: 35.7262, // ~5km north
      longitude: 139.7671,
      createdAt: "2026-08-29T11:30:00.000Z",
    });
    const far = report({
      id: `it-far-${Math.random().toString(36).slice(2)}`,
      latitude: 35.0, // ~75km south
      longitude: 139.7671,
      createdAt: "2026-08-29T11:30:00.000Z",
    });
    const old = report({
      id: `it-old-${Math.random().toString(36).slice(2)}`,
      createdAt: "2026-08-20T00:00:00.000Z",
    });
    const otherType = report({
      id: `it-other-${Math.random().toString(36).slice(2)}`,
      issueType: "accident",
      createdAt: "2026-08-29T11:30:00.000Z",
    });
    await repo.save(near);
    await repo.save(far);
    await repo.save(old);
    await repo.save(otherType);

    const found = await repo.findCandidates({
      issueType: "biker_gang",
      center,
      radiusKm: 20,
      since: new Date("2026-08-29T09:00:00.000Z"),
    });
    const ids = found.map((r) => r.id);
    assert.ok(ids.includes(near.id), "near report should match");
    assert.ok(!ids.includes(far.id), "far report is outside the bounding box");
    assert.ok(!ids.includes(old.id), "old report is outside the time window");
    assert.ok(!ids.includes(otherType.id), "other issue type must be excluded");
  } finally {
    await client.query("ROLLBACK");
    client.release();
    await pool.end();
  }
});
