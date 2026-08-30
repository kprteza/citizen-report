#!/usr/bin/env tsx
/**
 * Seed PostgreSQL with sample Japan reports for local development.
 *
 *   DATABASE_URL=postgres://citizen:citizen@127.0.0.1:5432/citizen_report npm run db:seed -w service
 *   npm run db:seed -w service -- --force   # truncate and re-insert
 */
import pg from "pg";
import {
  countReports,
  seedReports,
} from "../src/infrastructure/repositories/seedReports.js";
import { ensureSchema } from "../src/infrastructure/repositories/postgresReportRepository.js";
import { PostgresHeatCountRepository } from "../src/infrastructure/repositories/postgresHeatCountRepository.js";

const CONNECTION =
  process.env.DATABASE_URL ??
  "postgres://citizen:citizen@127.0.0.1:5432/citizen_report";

async function main() {
  const force = process.argv.includes("--force");
  const pool = new pg.Pool({ connectionString: CONNECTION });
  try {
    await ensureSchema(pool);
    const before = await countReports(pool);
    const inserted = await seedReports(pool, { force });
    const after = await countReports(pool);
    if (inserted > 0) {
      const heat = new PostgresHeatCountRepository(pool);
      const heatRows = await heat.rebuildFromReports();
      console.log(`[seed] Rebuilt ${heatRows} heat-count row(s).`);
    }
    if (inserted === 0 && !force) {
      console.log(`[seed] Skipped — ${before} report(s) already in database. Use --force to replace.`);
      return;
    }
    console.log(`[seed] Inserted ${inserted} sample report(s). Total: ${after}.`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("[seed] failed", err);
  process.exit(1);
});
