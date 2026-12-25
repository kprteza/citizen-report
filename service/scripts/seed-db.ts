#!/usr/bin/env tsx
/**
 * Load realistic Japan map fixture data into Postgres.
 *
 * Does not run on service startup, and refuses to run when NODE_ENV, APP_ENV,
 * or CITIZEN_REPORT_ENV is "production". Dummy rows are tagged `is_seed = TRUE`
 * (and use seed-map-* / seed-device-* ids) so they can be cleared later.
 *
 *   DATABASE_URL=postgres://citizen:citizen@127.0.0.1:5432/citizen_report npm run db:seed -w service
 *   npm run db:seed -w service -- --clear
 *   npm run db:seed:clear -w service
 *
 * The default command upserts stable seed-map-* rows (safe to repeat), tags
 * them as seed, and rebuilds area rollups from every report still in the
 * database. --clear deletes those dummy rows, then rebuilds rollups.
 * Reports you submitted yourself are left in place.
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
  const client = await pool.connect();
  try {
    await ensureSchema(client);
    await client.query("BEGIN");
    if (clear) {
      const removed = await clearMapFixture(client);
      const heatRows = await rebuildHeatCounts(client);
      await client.query("COMMIT");
      console.log(`[seed] Removed ${removed} dummy/seed row(s). Rollup rows: ${heatRows}.`);
      return;
    }
    const reports = await upsertMapFixture(client);
    const heatRows = await rebuildHeatCounts(client);
    await client.query("COMMIT");
    console.log(
      `[seed] Prefills ${reports.length} dummy report(s) and ${heatRows} area-rollup row(s).`,
    );
    console.log("[seed] Dummy rows are tagged is_seed. Clear later with npm run db:seed:clear.");
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // The original error is more useful than a rollback failure.
    }
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("[seed] failed", err);
  process.exit(1);
});
