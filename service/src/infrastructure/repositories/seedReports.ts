import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { Report } from "../../domain/report.js";
import type { IssueType } from "../../domain/issueType.js";
import { ISSUE_TYPES } from "../../domain/issueType.js";
import { resolveRegion } from "../regions/resolveRegion.js";

type SeedInput = {
  id?: string;
  deviceId: string;
  issueType: IssueType;
  latitude: number;
  longitude: number;
  note?: string;
  hoursAgo: number;
  isCorrelated?: boolean;
};

/** Representative Japan locations for local dashboard / map testing. */
const SEED_INPUTS: SeedInput[] = [
  // Ōme cluster (primary dev area)
  { deviceId: "seed-device-a", issueType: "illegal_garbage_dumping", latitude: 35.7883, longitude: 139.2944, note: "River bank near JR Ōme", hoursAgo: 2 },
  { deviceId: "seed-device-a", issueType: "noise_nuisance", latitude: 35.7891, longitude: 139.2962, hoursAgo: 5 },
  { deviceId: "seed-device-b", issueType: "bear_sighting", latitude: 35.7855, longitude: 139.2888, note: "Evening sighting", hoursAgo: 18 },
  { deviceId: "seed-device-c", issueType: "illegal_garbage_dumping", latitude: 35.7902, longitude: 139.2915, hoursAgo: 30 },
  { deviceId: "seed-device-c", issueType: "biker_gang", latitude: 35.787, longitude: 139.299, hoursAgo: 8, isCorrelated: true },
  // Tōkyō 23 wards
  { deviceId: "seed-device-d", issueType: "noise_nuisance", latitude: 35.6812, longitude: 139.7671, note: "Shinjuku station area", hoursAgo: 4 },
  { deviceId: "seed-device-d", issueType: "accident", latitude: 35.6595, longitude: 139.7004, hoursAgo: 12 },
  { deviceId: "seed-device-e", issueType: "barbecue_without_following_rules", latitude: 35.7148, longitude: 139.7967, hoursAgo: 24 },
  // Kanagawa
  { deviceId: "seed-device-f", issueType: "illegal_garbage_dumping", latitude: 35.4437, longitude: 139.638, hoursAgo: 6 },
  { deviceId: "seed-device-f", issueType: "noise_nuisance", latitude: 35.4657, longitude: 139.6222, hoursAgo: 40 },
  // Chiba
  { deviceId: "seed-device-g", issueType: "biker_gang", latitude: 35.6074, longitude: 140.1063, hoursAgo: 3 },
  // Saitama (sparse — should not dominate national map)
  { deviceId: "seed-device-h", issueType: "accident", latitude: 35.8617, longitude: 139.6455, hoursAgo: 48 },
  // Osaka
  { deviceId: "seed-device-i", issueType: "illegal_garbage_dumping", latitude: 34.6937, longitude: 135.5023, hoursAgo: 10 },
  { deviceId: "seed-device-i", issueType: "noise_nuisance", latitude: 34.7024, longitude: 135.4959, hoursAgo: 15 },
  { deviceId: "seed-device-j", issueType: "barbecue_without_following_rules", latitude: 34.6851, longitude: 135.5198, hoursAgo: 72 },
  // Kyoto
  { deviceId: "seed-device-k", issueType: "bear_sighting", latitude: 35.0116, longitude: 135.7681, hoursAgo: 96 },
  // Hokkaidō
  { deviceId: "seed-device-l", issueType: "illegal_garbage_dumping", latitude: 43.0618, longitude: 141.3545, hoursAgo: 20 },
  { deviceId: "seed-device-l", issueType: "biker_gang", latitude: 43.0642, longitude: 141.3469, hoursAgo: 22, isCorrelated: true },
  // Fukuoka
  { deviceId: "seed-device-m", issueType: "noise_nuisance", latitude: 33.5904, longitude: 130.4017, hoursAgo: 7 },
  // Okinawa
  { deviceId: "seed-device-n", issueType: "accident", latitude: 26.2124, longitude: 127.6809, hoursAgo: 14 },
  // Nagoya
  { deviceId: "seed-device-o", issueType: "illegal_garbage_dumping", latitude: 35.1815, longitude: 136.9066, hoursAgo: 36 },
];

function toReport(input: SeedInput, now: Date): Report {
  const createdAt = new Date(now.getTime() - input.hoursAgo * 3_600_000);
  const observedAt = new Date(createdAt.getTime() - 5 * 60_000);
  const region = resolveRegion({ latitude: input.latitude, longitude: input.longitude });
  return {
    id: input.id ?? `seed-${randomUUID()}`,
    deviceId: input.deviceId,
    issueType: input.issueType,
    latitude: input.latitude,
    longitude: input.longitude,
    note: input.note ?? null,
    photoKey: null,
    observedAt: observedAt.toISOString(),
    createdAt: createdAt.toISOString(),
    country: "JP",
    isCorrelated: input.isCorrelated ?? false,
    macroRegionCode: region.macroRegionCode,
    prefectureCode: region.prefectureCode,
    municipalityLgCode: region.municipalityLgCode,
  };
}

export function buildSeedReports(now = new Date()): Report[] {
  return SEED_INPUTS.map((input) => toReport(input, now));
}

export async function countReports(pool: Pool): Promise<number> {
  const { rows } = await pool.query<{ count: string }>(
    "SELECT COUNT(*)::text AS count FROM reports",
  );
  return Number(rows[0]?.count ?? 0);
}

/** Inserts sample reports when the table is empty. Returns rows inserted. */
export async function seedReportsIfEmpty(pool: Pool): Promise<number> {
  if ((await countReports(pool)) > 0) return 0;
  return seedReports(pool, { force: false });
}

/** Inserts sample reports. With force=true, clears the table first. */
export async function seedReports(
  pool: Pool,
  options: { force?: boolean } = {},
): Promise<number> {
  if (options.force) {
    await pool.query("TRUNCATE TABLE reports");
    await pool.query("TRUNCATE TABLE report_area_rollups");
    await pool.query("TRUNCATE TABLE report_area_daily_rollups");
  } else if ((await countReports(pool)) > 0) {
    return 0;
  }

  const reports = buildSeedReports();
  for (const report of reports) {
    await pool.query(
      `INSERT INTO reports
         (id, device_id, issue_type, latitude, longitude, note, photo_key, observed_at, created_at, country, is_correlated,
          macro_region_code, prefecture_code, municipality_lg_code, is_seed)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, TRUE)
       ON CONFLICT (id) DO NOTHING`,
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
  return reports.length;
}

export function isValidSeedReport(report: Report): boolean {
  return (
    (ISSUE_TYPES as readonly string[]).includes(report.issueType) &&
    report.country === "JP" &&
    report.latitude >= 24 &&
    report.latitude <= 46.5 &&
    report.longitude >= 122 &&
    report.longitude <= 155
  );
}
