import type { Pool, PoolClient } from "pg";
import type { IssueType } from "../../domain/issueType.js";
import type { HeatCountCell, HeatLayer } from "../../application/heatCounts.js";
import type { Report } from "../../domain/report.js";

export type Db = Pool | PoolClient;

const LAYER_COLUMN: Record<HeatLayer, string> = {
  macro: "macro_region_code",
  prefecture: "prefecture_code",
  municipality: "municipality_lg_code",
};

export function utcDay(value: Date | string): string {
  const iso = typeof value === "string" ? value : value.toISOString();
  return iso.slice(0, 10);
}

export function areaCellsForReport(
  report: Pick<Report, "macroRegionCode" | "prefectureCode" | "municipalityLgCode">,
): { layer: HeatLayer; areaCode: string }[] {
  const cells: { layer: HeatLayer; areaCode: string }[] = [];
  if (report.macroRegionCode) {
    cells.push({ layer: "macro", areaCode: report.macroRegionCode });
  }
  if (report.prefectureCode) {
    cells.push({ layer: "prefecture", areaCode: report.prefectureCode });
  }
  if (report.municipalityLgCode) {
    cells.push({ layer: "municipality", areaCode: report.municipalityLgCode });
  }
  return cells;
}

export function mergeHeatCells(
  ...groups: { region_id: string; count: number }[][]
): HeatCountCell[] {
  const byRegion = new Map<string, number>();
  for (const rows of groups) {
    for (const row of rows) {
      const next = (byRegion.get(row.region_id) ?? 0) + Number(row.count);
      byRegion.set(row.region_id, next);
    }
  }
  return [...byRegion.entries()]
    .filter(([, count]) => count > 0)
    .map(([regionId, count]) => ({ regionId, count }));
}

async function bumpAllTime(
  db: Db,
  layer: HeatLayer,
  areaCode: string,
  issueType: IssueType,
  delta: number,
): Promise<number> {
  const { rows } = await db.query<{ count: number }>(
    `INSERT INTO report_area_rollups (layer, area_code, issue_type, count)
     VALUES ($1, $2, $3, GREATEST(0, $4))
     ON CONFLICT (layer, area_code, issue_type)
     DO UPDATE SET count = GREATEST(0, report_area_rollups.count + $4)
     RETURNING count`,
    [layer, areaCode, issueType, delta],
  );
  return rows[0]?.count ?? Math.max(0, delta);
}

async function bumpDaily(
  db: Db,
  layer: HeatLayer,
  areaCode: string,
  issueType: IssueType,
  day: string,
  delta: number,
): Promise<void> {
  await db.query(
    `INSERT INTO report_area_daily_rollups (layer, area_code, issue_type, day, count)
     VALUES ($1, $2, $3, $4::date, GREATEST(0, $5))
     ON CONFLICT (layer, area_code, issue_type, day)
     DO UPDATE SET count = GREATEST(0, report_area_daily_rollups.count + $5)`,
    [layer, areaCode, issueType, day, delta],
  );
}

export async function bumpAreaRollup(
  db: Db,
  layer: HeatLayer,
  areaCode: string,
  issueType: IssueType,
  delta: number,
  observedAt: Date | string,
): Promise<number> {
  const count = await bumpAllTime(db, layer, areaCode, issueType, delta);
  await bumpDaily(db, layer, areaCode, issueType, utcDay(observedAt), delta);
  return count;
}

/** +1 or −1 on region, prefecture, and municipality in the caller's transaction. */
export async function bumpAreaRollupsForReport(
  db: Db,
  report: Pick<
    Report,
    | "issueType"
    | "observedAt"
    | "macroRegionCode"
    | "prefectureCode"
    | "municipalityLgCode"
  >,
  delta: number,
): Promise<void> {
  for (const { layer, areaCode } of areaCellsForReport(report)) {
    await bumpAreaRollup(db, layer, areaCode, report.issueType, delta, report.observedAt);
  }
}

export async function listAllTimeRollups(
  db: Db,
  layer: HeatLayer,
  issueType?: IssueType,
): Promise<{ region_id: string; count: number }[]> {
  const params: unknown[] = [layer];
  let sql = `SELECT area_code AS region_id, SUM(count)::int AS count
             FROM report_area_rollups
             WHERE layer = $1`;
  if (issueType) {
    params.push(issueType);
    sql += ` AND issue_type = $${params.length}`;
  }
  sql += ` GROUP BY area_code HAVING SUM(count) > 0`;
  const { rows } = await db.query<{ region_id: string; count: number }>(sql, params);
  return rows;
}

/**
 * Exact window: complete UTC days from daily rollups, plus the first (partial)
 * calendar day from an indexed `reports.observed_at` slice.
 */
export async function listSinceRollups(
  db: Db,
  layer: HeatLayer,
  since: Date,
  issueType?: IssueType,
): Promise<{ region_id: string; count: number }[]> {
  const sinceIso = since.toISOString();
  const sinceDay = utcDay(sinceIso);
  const column = LAYER_COLUMN[layer];
  const dailyParams: unknown[] = [layer, sinceDay];
  let dailySql = `SELECT area_code AS region_id, SUM(count)::int AS count
                  FROM report_area_daily_rollups
                  WHERE layer = $1 AND day > $2::date`;
  if (issueType) {
    dailyParams.push(issueType);
    dailySql += ` AND issue_type = $${dailyParams.length}`;
  }
  dailySql += ` GROUP BY area_code HAVING SUM(count) > 0`;

  const partialParams: unknown[] = [sinceIso, sinceDay];
  let partialSql = `SELECT ${column} AS region_id, COUNT(*)::int AS count
                    FROM reports
                    WHERE is_correlated = FALSE
                      AND ${column} IS NOT NULL
                      AND observed_at >= $1::timestamptz
                      AND observed_at < ($2::date + INTERVAL '1 day')`;
  if (issueType) {
    partialParams.push(issueType);
    partialSql += ` AND issue_type = $${partialParams.length}`;
  }
  partialSql += ` GROUP BY ${column}`;

  const daily = await db.query<{ region_id: string; count: number }>(dailySql, dailyParams);
  const partial = await db.query<{ region_id: string; count: number }>(
    partialSql,
    partialParams,
  );
  return mergeHeatCells(daily.rows, partial.rows).map((cell) => ({
    region_id: cell.regionId,
    count: cell.count,
  }));
}

const REBUILD_ALL_TIME = `
INSERT INTO report_area_rollups (layer, area_code, issue_type, count)
SELECT layer, area_code, issue_type, COUNT(*)::int
FROM (
  SELECT 'macro'::text AS layer, macro_region_code AS area_code, issue_type
    FROM reports
   WHERE is_correlated = FALSE AND macro_region_code IS NOT NULL
  UNION ALL
  SELECT 'prefecture', prefecture_code, issue_type
    FROM reports
   WHERE is_correlated = FALSE AND prefecture_code IS NOT NULL
  UNION ALL
  SELECT 'municipality', municipality_lg_code, issue_type
    FROM reports
   WHERE is_correlated = FALSE AND municipality_lg_code IS NOT NULL
) src
GROUP BY layer, area_code, issue_type`;

const REBUILD_DAILY = `
INSERT INTO report_area_daily_rollups (layer, area_code, issue_type, day, count)
SELECT layer, area_code, issue_type, day, COUNT(*)::int
FROM (
  SELECT 'macro'::text AS layer,
         macro_region_code AS area_code,
         issue_type,
         (observed_at AT TIME ZONE 'UTC')::date AS day
    FROM reports
   WHERE is_correlated = FALSE AND macro_region_code IS NOT NULL
  UNION ALL
  SELECT 'prefecture',
         prefecture_code,
         issue_type,
         (observed_at AT TIME ZONE 'UTC')::date
    FROM reports
   WHERE is_correlated = FALSE AND prefecture_code IS NOT NULL
  UNION ALL
  SELECT 'municipality',
         municipality_lg_code,
         issue_type,
         (observed_at AT TIME ZONE 'UTC')::date
    FROM reports
   WHERE is_correlated = FALSE AND municipality_lg_code IS NOT NULL
) src
GROUP BY layer, area_code, issue_type, day`;

export async function rebuildAreaRollups(db: Db): Promise<number> {
  await db.query("TRUNCATE report_area_rollups");
  await db.query("TRUNCATE report_area_daily_rollups");
  const allTime = await db.query(REBUILD_ALL_TIME);
  await db.query(REBUILD_DAILY);
  return allTime.rowCount ?? 0;
}

export async function rawReportCounts(
  db: Db,
  layer: HeatLayer,
  options: { since?: Date; issueType?: IssueType } = {},
): Promise<{ region_id: string; count: number }[]> {
  const column = LAYER_COLUMN[layer];
  const params: unknown[] = [];
  let sql = `SELECT ${column} AS region_id, COUNT(*)::int AS count
             FROM reports
             WHERE is_correlated = FALSE AND ${column} IS NOT NULL`;
  if (options.since) {
    params.push(options.since.toISOString());
    sql += ` AND observed_at >= $${params.length}::timestamptz`;
  }
  if (options.issueType) {
    params.push(options.issueType);
    sql += ` AND issue_type = $${params.length}`;
  }
  sql += ` GROUP BY ${column}`;
  const { rows } = await db.query<{ region_id: string; count: number }>(sql, params);
  return rows;
}
