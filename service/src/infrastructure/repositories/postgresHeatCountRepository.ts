import type { Pool, PoolClient } from "pg";
import type { IssueType } from "../../domain/issueType.js";
import type {
  HeatCountCell,
  HeatCountQuery,
  HeatCountRepository,
  HeatLayer,
} from "../../application/heatCounts.js";
import {
  municipalityBbox,
  prefectureBbox,
  resolveRegion,
} from "../regions/resolveRegion.js";
import { MACRO_REGIONS } from "../regions/macroRegions.js";

function bboxIntersects(
  a: [number, number, number, number],
  b: { minLat: number; maxLat: number; minLng: number; maxLng: number },
): boolean {
  const [minLng, minLat, maxLng, maxLat] = a;
  return b.maxLat >= minLat && b.minLat <= maxLat && b.maxLng >= minLng && b.minLng <= maxLng;
}

function regionInView(layer: HeatLayer, regionId: string, bbox: HeatCountQuery["bbox"]): boolean {
  if (!bbox) return true;
  if (layer === "municipality") {
    const box = municipalityBbox(regionId);
    if (!box) return false;
    const [bMinLat, bMinLng, bMaxLat, bMaxLng] = box;
    return bboxIntersects(bbox, { minLat: bMinLat, maxLat: bMaxLat, minLng: bMinLng, maxLng: bMaxLng });
  }
  if (layer === "prefecture") {
    const box = prefectureBbox(regionId);
    if (!box) return false;
    const [bMinLat, bMinLng, bMaxLat, bMaxLng] = box;
    return bboxIntersects(bbox, { minLat: bMinLat, maxLat: bMaxLat, minLng: bMinLng, maxLng: bMaxLng });
  }
  return true;
}

export class PostgresHeatCountRepository implements HeatCountRepository {
  constructor(private readonly pool: Pool | PoolClient) {}

  async increment(
    layer: HeatLayer,
    regionId: string,
    issueType: IssueType,
    delta = 1,
  ): Promise<number> {
    const { rows } = await this.pool.query<{ count: number }>(
      `INSERT INTO report_heat_counts (layer, region_id, issue_type, count)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (layer, region_id, issue_type)
       DO UPDATE SET count = report_heat_counts.count + EXCLUDED.count
       RETURNING count`,
      [layer, regionId, issueType, delta],
    );
    return rows[0]?.count ?? delta;
  }

  async decrement(
    layer: HeatLayer,
    regionId: string,
    issueType: IssueType,
    delta = 1,
  ): Promise<number> {
    const { rows } = await this.pool.query<{ count: number }>(
      `UPDATE report_heat_counts
       SET count = GREATEST(0, count - $4)
       WHERE layer = $1 AND region_id = $2 AND issue_type = $3
       RETURNING count`,
      [layer, regionId, issueType, delta],
    );
    return rows[0]?.count ?? 0;
  }

  async list(query: HeatCountQuery): Promise<HeatCountCell[]> {
    if (query.since) {
      const column = {
        macro: "macro_region_code",
        prefecture: "prefecture_code",
        municipality: "municipality_lg_code",
      }[query.layer];
      const params: unknown[] = [query.since.toISOString()];
      let sql = `SELECT ${column} AS region_id, COUNT(*)::int AS count
                 FROM reports
                 WHERE is_correlated = FALSE
                   AND ${column} IS NOT NULL
                   AND observed_at >= $1`;
      if (query.issueType) {
        params.push(query.issueType);
        sql += ` AND issue_type = $${params.length}`;
      }
      sql += ` GROUP BY ${column}`;
      const { rows } = await this.pool.query<{ region_id: string; count: number }>(sql, params);
      return rows
        .filter((row) => regionInView(query.layer, row.region_id, query.bbox))
        .map((row) => ({ regionId: row.region_id, count: row.count }));
    }

    const params: unknown[] = [query.layer];
    let sql = `SELECT region_id, SUM(count)::int AS count
               FROM report_heat_counts
               WHERE layer = $1`;
    if (query.issueType) {
      params.push(query.issueType);
      sql += ` AND issue_type = $${params.length}`;
    }
    sql += ` GROUP BY region_id`;

    const { rows } = await this.pool.query<{ region_id: string; count: number }>(sql, params);
    return rows
      .filter((row) => regionInView(query.layer, row.region_id, query.bbox))
      .map((row) => ({ regionId: row.region_id, count: row.count }));
  }

  async rebuildFromReports(): Promise<number> {
    await this.pool.query("TRUNCATE report_heat_counts");
    const layers: { layer: HeatLayer; column: string }[] = [
      { layer: "macro", column: "macro_region_code" },
      { layer: "prefecture", column: "prefecture_code" },
      { layer: "municipality", column: "municipality_lg_code" },
    ];
    let total = 0;
    for (const { layer, column } of layers) {
      const { rowCount } = await this.pool.query(
        `INSERT INTO report_heat_counts (layer, region_id, issue_type, count)
         SELECT $1, ${column}, issue_type, COUNT(*)::int
         FROM reports
         WHERE is_correlated = FALSE AND ${column} IS NOT NULL
         GROUP BY ${column}, issue_type`,
        [layer],
      );
      total += rowCount ?? 0;
    }
    return total;
  }
}

/** Fills region columns on reports ingested before region resolution existed. */
export async function backfillReportRegions(pool: Pool): Promise<number> {
  const { rows } = await pool.query<{ id: string; latitude: number; longitude: number }>(
    `SELECT id, latitude, longitude FROM reports WHERE prefecture_code IS NULL`,
  );
  for (const row of rows) {
    const region = resolveRegion({ latitude: row.latitude, longitude: row.longitude });
    await pool.query(
      `UPDATE reports
       SET macro_region_code = $1, prefecture_code = $2, municipality_lg_code = $3
       WHERE id = $4`,
      [region.macroRegionCode, region.prefectureCode, region.municipalityLgCode, row.id],
    );
  }
  return rows.length;
}

/** Ensures heat-count table and report region columns exist on older databases. */
export async function ensureHeatSchema(pool: Pool): Promise<void> {
  await pool.query(`
    ALTER TABLE reports ADD COLUMN IF NOT EXISTS macro_region_code TEXT;
    ALTER TABLE reports ADD COLUMN IF NOT EXISTS prefecture_code TEXT;
    ALTER TABLE reports ADD COLUMN IF NOT EXISTS municipality_lg_code TEXT;
  `);
}

export function macroRegionBboxes(): Record<string, [number, number, number, number]> {
  const out: Record<string, [number, number, number, number]> = {};
  for (const macro of MACRO_REGIONS) {
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const pref of macro.prefectureCodes) {
      const box = prefectureBbox(pref);
      if (!box) continue;
      minLat = Math.min(minLat, box[0]);
      minLng = Math.min(minLng, box[1]);
      maxLat = Math.max(maxLat, box[2]);
      maxLng = Math.max(maxLng, box[3]);
    }
    if (Number.isFinite(minLat)) {
      out[macro.code] = [minLat, minLng, maxLat, maxLng];
    }
  }
  return out;
}
