import type { Pool, PoolClient } from "pg";
import type { Report } from "../../domain/report.js";
import { assertSeedingAllowed } from "./seedGuard.js";
import {
  LEGACY_SEED_DEVICE_PREFIX,
  MAP_FIXTURE_DEVICE_ID,
  MAP_FIXTURE_ID_PREFIX,
  buildMapFixtureReports,
} from "./mapFixture.js";
import { PostgresHeatCountRepository } from "./postgresHeatCountRepository.js";

type Db = Pool | PoolClient;

const UPSERT = `INSERT INTO reports
     (id, device_id, issue_type, latitude, longitude, note, photo_key, observed_at, created_at, country, is_correlated,
      macro_region_code, prefecture_code, municipality_lg_code, is_seed)
   VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, TRUE)
   ON CONFLICT (id) DO UPDATE SET
     device_id = EXCLUDED.device_id,
     issue_type = EXCLUDED.issue_type,
     latitude = EXCLUDED.latitude,
     longitude = EXCLUDED.longitude,
     note = EXCLUDED.note,
     observed_at = EXCLUDED.observed_at,
     created_at = EXCLUDED.created_at,
     country = EXCLUDED.country,
     is_correlated = EXCLUDED.is_correlated,
     macro_region_code = EXCLUDED.macro_region_code,
     prefecture_code = EXCLUDED.prefecture_code,
     municipality_lg_code = EXCLUDED.municipality_lg_code,
     is_seed = TRUE`;

async function upsertReport(db: Db, report: Report): Promise<void> {
  await db.query(UPSERT, [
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
  ]);
}

/** Deletes tagged dummy/seed rows. Citizen-submitted reports stay. */
export async function clearMapFixture(db: Db): Promise<number> {
  assertSeedingAllowed();
  const { rowCount } = await db.query(
    `DELETE FROM reports
      WHERE is_seed = TRUE
         OR id LIKE $1
         OR device_id = $2
         OR device_id LIKE $3`,
    [`${MAP_FIXTURE_ID_PREFIX}%`, MAP_FIXTURE_DEVICE_ID, `${LEGACY_SEED_DEVICE_PREFIX}%`],
  );
  return rowCount ?? 0;
}

/**
 * Inserts or updates the map fixture. Safe to run more than once: ids are stable,
 * so a second run refreshes timestamps instead of duplicating rows.
 */
export async function upsertMapFixture(db: Db, now = new Date()): Promise<Report[]> {
  assertSeedingAllowed();
  const reports = buildMapFixtureReports(now);
  for (const report of reports) {
    await upsertReport(db, report);
  }
  return reports;
}

export async function rebuildHeatCounts(db: Db): Promise<number> {
  const heat = new PostgresHeatCountRepository(db);
  return heat.rebuildFromReports();
}
