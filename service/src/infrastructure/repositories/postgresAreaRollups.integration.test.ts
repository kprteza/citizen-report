import { test } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import type { HeatLayer } from "../../application/heatCounts.js";
import type { IssueType } from "../../domain/issueType.js";
import type { Report } from "../../domain/report.js";
import { GetHeatMapUseCase } from "../../application/getHeatMap.js";
import { resolveRegion } from "../regions/resolveRegion.js";
import { PostgresHeatCountRepository } from "./postgresHeatCountRepository.js";
import { PostgresReportRepository, ensureSchema } from "./postgresReportRepository.js";
import { rawReportCounts } from "./areaRollups.js";

const RUN = process.env.RUN_DB_TESTS === "1";
const CONNECTION =
  process.env.DATABASE_URL ??
  "postgres://citizen:citizen@127.0.0.1:5432/citizen_report";

const NOW = new Date("2026-12-25T12:00:00.000Z");

const PLACES = {
  tokyo: { latitude: 35.6812, longitude: 139.7671 },
  osaka: { latitude: 34.6937, longitude: 135.5023 },
  sapporo: { latitude: 43.0618, longitude: 141.3545 },
} as const;

function hoursAgo(hours: number): string {
  return new Date(NOW.getTime() - hours * 3_600_000).toISOString();
}

function reportAt(
  id: string,
  place: keyof typeof PLACES,
  issueType: IssueType,
  hours: number,
  correlated = false,
): Report {
  const loc = PLACES[place];
  const region = resolveRegion(loc);
  const at = hoursAgo(hours);
  return {
    id,
    deviceId: `rollup-${id}`,
    issueType,
    latitude: loc.latitude,
    longitude: loc.longitude,
    note: null,
    photoKey: null,
    observedAt: at,
    createdAt: at,
    country: "JP",
    isCorrelated: correlated,
    macroRegionCode: region.macroRegionCode,
    prefectureCode: region.prefectureCode,
    municipalityLgCode: region.municipalityLgCode,
  };
}

async function insertRaw(client: pg.PoolClient, report: Report): Promise<void> {
  await client.query(
    `INSERT INTO reports
       (id, device_id, issue_type, latitude, longitude, note, photo_key, observed_at, created_at, country, is_correlated,
        macro_region_code, prefecture_code, municipality_lg_code)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
    [
      report.id,
      report.deviceId,
      report.issueType,
      report.latitude,
      report.longitude,
      report.note,
      report.photoKey,
      report.observedAt,
      report.createdAt,
      report.country,
      report.isCorrelated,
      report.macroRegionCode ?? null,
      report.prefectureCode ?? null,
      report.municipalityLgCode ?? null,
    ],
  );
}

function byRegion(rows: { region_id?: string; regionId?: string; count: number }[]) {
  const map = new Map<string, number>();
  for (const row of rows) {
    map.set(row.regionId ?? row.region_id ?? "", Number(row.count));
  }
  return map;
}

function assertSameCounts(
  actual: Map<string, number>,
  expected: Map<string, number>,
  label: string,
) {
  assert.equal(actual.size, expected.size, `${label} region count`);
  for (const [regionId, count] of expected) {
    assert.equal(actual.get(regionId), count, `${label} ${regionId}`);
  }
}

test("area rollups backfill, increment in one transaction, and serve heatmap", async (t) => {
  if (!RUN) {
    t.skip("set RUN_DB_TESTS=1 to check Postgres area rollups");
    return;
  }

  const pool = new pg.Pool({ connectionString: CONNECTION });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await ensureSchema(client);
    await client.query(
      "DELETE FROM reports WHERE id LIKE 'rollup-%' OR device_id LIKE 'rollup-%'",
    );

    const seed = [
      reportAt("rollup-t1", "tokyo", "illegal_garbage_dumping", 2),
      reportAt("rollup-t2", "tokyo", "noise_nuisance", 8),
      reportAt("rollup-t3", "tokyo", "illegal_garbage_dumping", 40),
      reportAt("rollup-o1", "osaka", "bear_sighting", 6),
      reportAt("rollup-s1", "sapporo", "accident", 200),
      reportAt("rollup-t-corr", "tokyo", "biker_gang", 3, true),
    ];
    for (const row of seed) {
      await insertRaw(client, row);
    }

    const heat = new PostgresHeatCountRepository(client);
    await client.query("TRUNCATE report_area_rollups, report_area_daily_rollups");
    const rebuilt = await heat.rebuildFromReports();
    assert.ok(rebuilt > 0, "backfill should insert all-time rollup rows");

    const layers: HeatLayer[] = ["macro", "prefecture", "municipality"];
    const windows: { label: string; since?: Date; issueType?: IssueType }[] = [
      { label: "all" },
      { label: "24h", since: new Date(NOW.getTime() - 24 * 3_600_000) },
      { label: "7d", since: new Date(NOW.getTime() - 7 * 24 * 3_600_000) },
      { label: "30d", since: new Date(NOW.getTime() - 30 * 24 * 3_600_000) },
      { label: "garbage", issueType: "illegal_garbage_dumping" },
      {
        label: "garbage 7d",
        since: new Date(NOW.getTime() - 7 * 24 * 3_600_000),
        issueType: "illegal_garbage_dumping",
      },
    ];

    const heatmap = new GetHeatMapUseCase(heat);
    for (const layer of layers) {
      for (const window of windows) {
        const raw = byRegion(
          await rawReportCounts(client, layer, {
            since: window.since,
            issueType: window.issueType,
          }),
        );
        const fromRollup = byRegion(
          await heatmap.execute({
            layer,
            since: window.since,
            issueType: window.issueType,
          }),
        );
        assertSameCounts(fromRollup, raw, `${layer} ${window.label}`);
      }
    }

    const { rows: planRows } = await client.query(
      `EXPLAIN SELECT area_code, SUM(count)::int AS count
         FROM report_area_rollups
        WHERE layer = 'prefecture'
        GROUP BY area_code`,
    );
    const plan = JSON.stringify(planRows);
    assert.match(plan, /report_area_rollups/);
    assert.doesNotMatch(plan, /"reports"/);

    const extra = reportAt("rollup-t-new", "tokyo", "arson", 1);
    const layersForExtra: { layer: HeatLayer; areaCode: string }[] = [
      { layer: "macro", areaCode: extra.macroRegionCode! },
      { layer: "prefecture", areaCode: extra.prefectureCode! },
      { layer: "municipality", areaCode: extra.municipalityLgCode! },
    ];
    async function rollupCount(layer: HeatLayer, areaCode: string): Promise<number> {
      const { rows } = await client.query<{ count: string }>(
        `SELECT COALESCE(SUM(count), 0)::text AS count
           FROM report_area_rollups
          WHERE layer = $1 AND area_code = $2 AND issue_type = 'arson'`,
        [layer, areaCode],
      );
      return Number(rows[0]?.count ?? 0);
    }
    async function dailyCount(layer: HeatLayer, areaCode: string): Promise<number> {
      const { rows } = await client.query<{ count: string }>(
        `SELECT COALESCE(SUM(count), 0)::text AS count
           FROM report_area_daily_rollups
          WHERE layer = $1 AND area_code = $2 AND issue_type = 'arson' AND day = $3::date`,
        [layer, areaCode, extra.observedAt.slice(0, 10)],
      );
      return Number(rows[0]?.count ?? 0);
    }
    const beforeByLayer = new Map<string, number>();
    const beforeDaily = new Map<string, number>();
    for (const cell of layersForExtra) {
      beforeByLayer.set(cell.layer, await rollupCount(cell.layer, cell.areaCode));
      beforeDaily.set(cell.layer, await dailyCount(cell.layer, cell.areaCode));
    }
    const before = beforeByLayer.get("prefecture") ?? 0;

    const repo = new PostgresReportRepository(client);
    await repo.save(extra);

    for (const cell of layersForExtra) {
      assert.equal(
        await rollupCount(cell.layer, cell.areaCode),
        (beforeByLayer.get(cell.layer) ?? 0) + 1,
        `${cell.layer} all-time +1`,
      );
      assert.equal(
        await dailyCount(cell.layer, cell.areaCode),
        (beforeDaily.get(cell.layer) ?? 0) + 1,
        `${cell.layer} daily +1`,
      );
    }

    const afterSave = byRegion(
      await heatmap.execute({ layer: "prefecture", issueType: "arson" }),
    );
    assert.equal(afterSave.get(extra.prefectureCode!), before + 1);

    await repo.markCorrelated(extra.id);
    const afterCorr = byRegion(
      await heatmap.execute({ layer: "prefecture", issueType: "arson" }),
    );
    assert.equal(afterCorr.get(extra.prefectureCode!) ?? 0, before);

    await heat.decrement("prefecture", "rollup-missing", "arson", 5, extra.observedAt);
    const { rows: neverNeg } = await client.query<{ count: number }>(
      `SELECT count FROM report_area_rollups
        WHERE layer = 'prefecture' AND area_code = 'rollup-missing' AND issue_type = 'arson'`,
    );
    assert.equal(Number(neverNeg[0]?.count ?? 0), 0);

    const { rows: arsonBeforeRollback } = await client.query<{ n: string }>(
      `SELECT COALESCE(SUM(count), 0)::text AS n FROM report_area_rollups
        WHERE issue_type = 'arson'`,
    );
    const rollbackRepo = new PostgresReportRepository(client);
    await client.query("SAVEPOINT before_rolled_save");
    const rolled = reportAt("rollup-t-rollback", "tokyo", "arson", 0);
    await rollbackRepo.save(rolled);
    const { rows: mid } = await client.query<{ n: string }>(
      `SELECT COUNT(*)::text AS n FROM reports WHERE id = $1`,
      [rolled.id],
    );
    assert.equal(Number(mid[0]?.n), 1);
    const { rows: arsonMid } = await client.query<{ n: string }>(
      `SELECT COALESCE(SUM(count), 0)::text AS n FROM report_area_rollups
        WHERE issue_type = 'arson'`,
    );
    assert.equal(
      Number(arsonMid[0]?.n),
      Number(arsonBeforeRollback[0]?.n) + 3,
      "save must +1 region, prefecture, and municipality before rollback",
    );
    await client.query("ROLLBACK TO SAVEPOINT before_rolled_save");
    const { rows: gone } = await client.query<{ n: string }>(
      `SELECT COUNT(*)::text AS n FROM reports WHERE id = $1`,
      [rolled.id],
    );
    assert.equal(Number(gone[0]?.n), 0);
    const { rows: rollupGone } = await client.query<{ n: string }>(
      `SELECT COALESCE(SUM(count), 0)::text AS n FROM report_area_rollups
        WHERE issue_type = 'arson'`,
    );
    assert.equal(
      Number(rollupGone[0]?.n),
      Number(arsonBeforeRollback[0]?.n),
      "rolled-back save must not keep rollup +1",
    );
  } finally {
    await client.query("ROLLBACK");
    client.release();
    await pool.end();
  }
});
