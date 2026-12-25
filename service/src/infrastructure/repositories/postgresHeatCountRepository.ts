import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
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
import {
  bumpAreaRollup,
  listAllTimeRollups,
  listSinceRollups,
  rebuildAreaRollups,
} from "./areaRollups.js";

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
    observedAt?: Date | string,
  ): Promise<number> {
    return bumpAreaRollup(
      this.pool,
      layer,
      regionId,
      issueType,
      delta,
      observedAt ?? new Date(),
    );
  }

  async decrement(
    layer: HeatLayer,
    regionId: string,
    issueType: IssueType,
    delta = 1,
    observedAt?: Date | string,
  ): Promise<number> {
    return bumpAreaRollup(
      this.pool,
      layer,
      regionId,
      issueType,
      -Math.abs(delta),
      observedAt ?? new Date(),
    );
  }

  async list(query: HeatCountQuery): Promise<HeatCountCell[]> {
    const rows = query.since
      ? await listSinceRollups(this.pool, query.layer, query.since, query.issueType)
      : await listAllTimeRollups(this.pool, query.layer, query.issueType);
    return rows
      .filter((row) => regionInView(query.layer, row.region_id, query.bbox))
      .map((row) => ({ regionId: row.region_id, count: row.count }));
  }

  async rebuildFromReports(): Promise<number> {
    return rebuildAreaRollups(this.pool);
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
export async function ensureHeatSchema(pool: Pool | PoolClient): Promise<void> {
  await pool.query(`
    ALTER TABLE reports ADD COLUMN IF NOT EXISTS macro_region_code TEXT;
    ALTER TABLE reports ADD COLUMN IF NOT EXISTS prefecture_code TEXT;
    ALTER TABLE reports ADD COLUMN IF NOT EXISTS municipality_lg_code TEXT;
    ALTER TABLE reports ADD COLUMN IF NOT EXISTS is_seed BOOLEAN NOT NULL DEFAULT FALSE;
  `);
}

export async function applyAreaRollupMigration(pool: Pool | PoolClient): Promise<void> {
  const here = dirname(fileURLToPath(import.meta.url));
  const migrationsDir = join(here, "../../../db/migrations");
  const files = readdirSync(migrationsDir)
    .filter((name) => name.endsWith(".sql"))
    .sort();
  for (const name of files) {
    const sql = readFileSync(join(migrationsDir, name), "utf8");
    await pool.query(sql);
  }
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
