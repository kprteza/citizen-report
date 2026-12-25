import { test } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import type { HeatCountCell } from "../../application/heatCounts.js";
import type { IssueType } from "../../domain/issueType.js";
import type { HeatLayer } from "../../application/heatCounts.js";
import { ensureSchema } from "./postgresReportRepository.js";
import { PostgresHeatCountRepository } from "./postgresHeatCountRepository.js";
import {
  buildMapFixtureReports,
  countFixtureByRegion,
} from "./mapFixture.js";
import { clearMapFixture, upsertMapFixture } from "./seedMapData.js";

const RUN = process.env.RUN_DB_TESTS === "1";
const CONNECTION =
  process.env.DATABASE_URL ??
  "postgres://citizen:citizen@127.0.0.1:5432/citizen_report";

const NOW = new Date("2026-06-15T00:00:00.000Z");

function since(hours: number): Date {
  return new Date(NOW.getTime() - hours * 3_600_000);
}

function assertCounts(actual: HeatCountCell[], expected: Map<string, number>, label: string) {
  const got = new Map(actual.map((cell) => [cell.regionId, cell.count]));
  assert.equal(got.size, expected.size, `${label} region count`);
  for (const [regionId, count] of expected) {
    assert.equal(got.get(regionId), count, `${label} ${regionId}`);
  }
}

test("postgres heat counts match the fixture at several zoom, time, and layer combinations", async (t) => {
  if (!RUN) {
    t.skip("set RUN_DB_TESTS=1 to check Postgres heat counts");
    return;
  }

  const reports = buildMapFixtureReports(NOW);
  const pool = new pg.Pool({ connectionString: CONNECTION });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await ensureSchema(client);
    await client.query("DELETE FROM reports");
    await clearMapFixture(client);
    await upsertMapFixture(client, NOW);
    const heat = new PostgresHeatCountRepository(client);
    await heat.rebuildFromReports();

    const cases: { layer: HeatLayer; since?: Date; issueType?: IssueType; label: string }[] = [
      { layer: "macro", label: "macro all" },
      { layer: "prefecture", label: "prefecture all" },
      { layer: "municipality", label: "municipality all" },
      { layer: "prefecture", since: since(24), label: "prefecture 24h" },
      { layer: "prefecture", since: since(24 * 7), label: "prefecture 7d" },
      { layer: "macro", since: since(24 * 30), label: "macro 30d" },
      { layer: "municipality", since: since(24 * 365), label: "municipality 365d" },
      {
        layer: "prefecture",
        issueType: "illegal_garbage_dumping",
        label: "prefecture garbage",
      },
      {
        layer: "macro",
        since: since(24 * 7),
        issueType: "bear_sighting",
        label: "macro bears 7d",
      },
      {
        layer: "municipality",
        since: since(24),
        issueType: "noise_nuisance",
        label: "municipality noise 24h",
      },
    ];

    for (const item of cases) {
      const actual = await heat.list({
        layer: item.layer,
        since: item.since,
        issueType: item.issueType,
      });
      const expected = countFixtureByRegion(reports, item.layer, {
        since: item.since,
        issueType: item.issueType,
      });
      assertCounts(actual, expected, item.label);
    }

    const tokyoDay = await heat.list({
      layer: "prefecture",
      since: since(24),
      bbox: [138.8, 35.2, 140.2, 36.2],
    });
    assert.ok(tokyoDay.some((cell) => cell.regionId === "tokyo" && cell.count > 0));
    assert.equal(
      tokyoDay.find((cell) => cell.regionId === "hokkaido"),
      undefined,
    );

    const zoomed = await heat.list({
      layer: "municipality",
      since: since(24 * 30),
      bbox: [139.65, 35.64, 139.75, 35.75],
    });
    const zoomedExpected = countFixtureByRegion(reports, "municipality", {
      since: since(24 * 30),
    });
    for (const cell of zoomed) {
      assert.equal(cell.count, zoomedExpected.get(cell.regionId), cell.regionId);
    }
    assert.ok(zoomed.length > 0);
  } finally {
    await client.query("ROLLBACK");
    client.release();
    await pool.end();
  }
});

test("dummy fixture rows are tagged is_seed and clear leaves citizen reports", async (t) => {
  if (!RUN) {
    t.skip("set RUN_DB_TESTS=1 to check Postgres seed tagging");
    return;
  }

  const pool = new pg.Pool({ connectionString: CONNECTION });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await ensureSchema(client);
    await upsertMapFixture(client, NOW);
    const { rows: tagged } = await client.query<{ n: string }>(
      `SELECT COUNT(*)::text AS n FROM reports WHERE is_seed = TRUE`,
    );
    assert.ok(Number(tagged[0]?.n) > 0, "fixture rows must be tagged is_seed");

    await client.query(
      `INSERT INTO reports
         (id, device_id, issue_type, latitude, longitude, note, photo_key, observed_at, created_at, country, is_correlated,
          macro_region_code, prefecture_code, municipality_lg_code, is_seed)
       VALUES ('citizen-keep', 'phone-1', 'accident', 35.6812, 139.7671, NULL, NULL, $1, $1, 'JP', FALSE,
               'kanto', 'tokyo', '131016', FALSE)`,
      [NOW.toISOString()],
    );

    const removed = await clearMapFixture(client);
    assert.ok(removed > 0, "clear must delete dummy rows");
    const { rows: dummyLeft } = await client.query<{ n: string }>(
      `SELECT COUNT(*)::text AS n FROM reports WHERE is_seed = TRUE`,
    );
    assert.equal(Number(dummyLeft[0]?.n), 0);
    const { rows: citizen } = await client.query<{ n: string }>(
      `SELECT COUNT(*)::text AS n FROM reports WHERE id = 'citizen-keep'`,
    );
    assert.equal(Number(citizen[0]?.n), 1, "citizen reports must survive seed clear");
  } finally {
    await client.query("ROLLBACK");
    client.release();
    await pool.end();
  }
});
