#!/usr/bin/env tsx
/**
 * Load realistic Japan map fixture data into Postgres.
 *
 * Does not run on service startup, and refuses to run when NODE_ENV, APP_ENV,
 * or CITIZEN_REPORT_ENV is "production".
 *
 *   DATABASE_URL=postgres://citizen:citizen@127.0.0.1:5432/citizen_report npm run db:seed -w service
 *   npm run db:seed -w service -- --clear
 *
 * The default command upserts stable seed-map-* rows (safe to repeat) and
 * rebuilds heat counts from every report still in the database.
 * --clear deletes those rows and the older seed-device-* sample, then rebuilds
 * heat counts. Reports you submitted yourself are left in place.
 */
import pg from "pg";
import { assertSeedingAllowed } from "../src/infrastructure/repositories/seedGuard.js";
import { ensureSchema } from "../src/infrastructure/repositories/postgresReportRepository.js";
import {
  clearMapFixture,
  rebuildHeatCounts,
  upsertMapFixture,
} from "../src/infrastructure/repositories/seedMapData.js";

const CONNECTION =
  process.env.DATABASE_URL ??
  "postgres://citizen:citizen@127.0.0.1:5432/citizen_report";

async function main() {
  assertSeedingAllowed();
  const clear = process.argv.includes("--clear");
  const pool = new pg.Pool({ connectionString: CONNECTION });
  try {
    await ensureSchema(pool);
    if (clear) {
      const removed = await clearMapFixture(pool);
      const heatRows = await rebuildHeatCounts(pool);
      console.log(`[seed] Removed ${removed} map-fixture row(s). Heat rows: ${heatRows}.`);
      return;
    }
    const reports = await upsertMapFixture(pool);
    const heatRows = await rebuildHeatCounts(pool);
    console.log(
      `[seed] Upserted ${reports.length} map-fixture report(s). Heat rows: ${heatRows}.`,
    );
    console.log("[seed] Run again any time. Use --clear to remove the fixture.");
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("[seed] failed", err);
  process.exit(1);
});
