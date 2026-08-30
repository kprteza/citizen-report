import type { IssueType } from "./issueType.js";
import { isWithinMeters } from "./geo.js";
import type { Report, ReportInput } from "./report.js";

export interface DedupePolicy {
  radiusMeters: number;
  windowMs: number;
}

const ONE_HOUR_MS = 60 * 60 * 1000;

export const DEFAULT_DEDUPE_POLICY: DedupePolicy = {
  radiusMeters: 100,
  windowMs: ONE_HOUR_MS,
};

export function dedupePolicyFor(issueType: IssueType): DedupePolicy {
  switch (issueType) {
    case "noise_nuisance":
    case "biker_gang":
      return { radiusMeters: 100, windowMs: ONE_HOUR_MS };
    case "illegal_garbage_dumping":
    case "barbecue_without_following_rules":
      return { radiusMeters: 80, windowMs: ONE_HOUR_MS };
    case "accident":
    case "bear_sighting":
      return { radiusMeters: 150, windowMs: ONE_HOUR_MS };
    default:
      return DEFAULT_DEDUPE_POLICY;
  }
}

/**
 * A candidate report is a duplicate when the SAME device reports the SAME issue
 * type at effectively the SAME location within the dedupe time window.
 */
export function isDuplicate(
  candidate: ReportInput,
  existing: Report[],
  now: Date,
  policy: DedupePolicy = DEFAULT_DEDUPE_POLICY,
): boolean {
  const cutoff = now.getTime() - policy.windowMs;
  return existing.some((prior) => {
    if (prior.deviceId !== candidate.deviceId) return false;
    if (prior.issueType !== candidate.issueType) return false;
    if (new Date(prior.createdAt).getTime() < cutoff) return false;
    return isWithinMeters(
      candidate.location,
      { latitude: prior.latitude, longitude: prior.longitude },
      policy.radiusMeters,
    );
  });
}
