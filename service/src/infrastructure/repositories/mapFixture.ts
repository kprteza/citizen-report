import type { Report } from "../../domain/report.js";
import { ISSUE_TYPES, type IssueType } from "../../domain/issueType.js";
import type { HeatLayer } from "../../application/heatCounts.js";
import { resolveRegion } from "../regions/resolveRegion.js";

export const MAP_FIXTURE_DEVICE_ID = "seed-map";
export const MAP_FIXTURE_ID_PREFIX = "seed-map-";

/** Legacy rows from the small startup sample, cleared with the map fixture. */
export const LEGACY_SEED_DEVICE_PREFIX = "seed-device-";

interface FixturePlace {
  name: string;
  latitude: number;
  longitude: number;
  /** Reports scattered around this point. Higher means a dense cluster. */
  count: number;
}

/**
 * Dense urban clusters plus sparse countryside. Counts are intentionally uneven
 * so national, prefecture, and municipality zooms show different heat.
 */
const PLACES: FixturePlace[] = [
  { name: "Shinjuku", latitude: 35.6938, longitude: 139.7034, count: 28 },
  { name: "Shibuya", latitude: 35.6595, longitude: 139.7004, count: 22 },
  { name: "Ikebukuro", latitude: 35.7295, longitude: 139.7109, count: 16 },
  { name: "Ome", latitude: 35.7883, longitude: 139.275, count: 18 },
  { name: "Yokohama", latitude: 35.4437, longitude: 139.638, count: 14 },
  { name: "Chiba", latitude: 35.6074, longitude: 140.1063, count: 8 },
  { name: "Saitama", latitude: 35.8617, longitude: 139.6455, count: 6 },
  { name: "Osaka", latitude: 34.6937, longitude: 135.5023, count: 24 },
  { name: "Kyoto", latitude: 35.0116, longitude: 135.7681, count: 8 },
  { name: "Nagoya", latitude: 35.1815, longitude: 136.9066, count: 12 },
  { name: "Sapporo", latitude: 43.0618, longitude: 141.3545, count: 7 },
  { name: "Sendai", latitude: 38.2682, longitude: 140.8694, count: 5 },
  { name: "Fukuoka", latitude: 33.5904, longitude: 130.4017, count: 9 },
  { name: "Hiroshima", latitude: 34.3853, longitude: 132.4553, count: 5 },
  { name: "Naha", latitude: 26.2124, longitude: 127.6809, count: 4 },
  { name: "Wakkanai", latitude: 45.4156, longitude: 141.6731, count: 2 },
  { name: "Kushiro", latitude: 42.9849, longitude: 144.3817, count: 1 },
  { name: "Aomori", latitude: 40.8222, longitude: 140.7474, count: 2 },
  { name: "Niigata", latitude: 37.9162, longitude: 139.0364, count: 2 },
  { name: "Kanazawa", latitude: 36.5613, longitude: 136.6562, count: 2 },
  { name: "Matsuyama", latitude: 33.8392, longitude: 132.7657, count: 2 },
  { name: "Kochi", latitude: 33.5597, longitude: 133.5311, count: 1 },
  { name: "Kagoshima", latitude: 31.5966, longitude: 130.5571, count: 2 },
];

/** Hours before `now`. Mix of today, this week, this month, this year, and older. */
const AGE_HOURS = [2, 8, 18, 36, 72, 144, 480, 960, 2880, 9600, 19200];

function hashUnit(n: number): number {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

export function buildMapFixtureReports(now = new Date()): Report[] {
  const reports: Report[] = [];
  let serial = 0;
  PLACES.forEach((place, placeIndex) => {
    for (let i = 0; i < place.count; i += 1) {
      serial += 1;
      const issueType = ISSUE_TYPES[(placeIndex + i) % ISSUE_TYPES.length] as IssueType;
      const hoursAgo = AGE_HOURS[(placeIndex + i) % AGE_HOURS.length]!;
      const angle = hashUnit(serial) * Math.PI * 2;
      const radius = (0.002 + hashUnit(serial + 17) * (place.count >= 8 ? 0.012 : 0.004));
      const latitude = place.latitude + Math.sin(angle) * radius;
      const longitude = place.longitude + Math.cos(angle) * radius * 1.15;
      const createdAt = new Date(now.getTime() - hoursAgo * 3_600_000);
      const observedAt = new Date(createdAt.getTime() - 5 * 60_000);
      const region = resolveRegion({ latitude, longitude });
      reports.push({
        id: `${MAP_FIXTURE_ID_PREFIX}${String(serial).padStart(4, "0")}`,
        deviceId: MAP_FIXTURE_DEVICE_ID,
        issueType,
        latitude,
        longitude,
        note: `${place.name} sample`,
        photoKey: null,
        observedAt: observedAt.toISOString(),
        createdAt: createdAt.toISOString(),
        country: "JP",
        isCorrelated: false,
        macroRegionCode: region.macroRegionCode,
        prefectureCode: region.prefectureCode,
        municipalityLgCode: region.municipalityLgCode,
      });
    }
  });
  return reports;
}

export function countFixtureByRegion(
  reports: Report[],
  layer: HeatLayer,
  options: { since?: Date; issueType?: IssueType } = {},
): Map<string, number> {
  const sinceMs = options.since?.getTime();
  const counts = new Map<string, number>();
  for (const report of reports) {
    if (report.isCorrelated) continue;
    if (options.issueType && report.issueType !== options.issueType) continue;
    if (sinceMs !== undefined && new Date(report.observedAt).getTime() < sinceMs) continue;
    const regionId =
      layer === "macro"
        ? report.macroRegionCode
        : layer === "prefecture"
          ? report.prefectureCode
          : report.municipalityLgCode;
    if (!regionId) continue;
    counts.set(regionId, (counts.get(regionId) ?? 0) + 1);
  }
  return counts;
}

export function sumCounts(counts: Map<string, number>): number {
  let total = 0;
  for (const count of counts.values()) total += count;
  return total;
}
