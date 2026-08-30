import { distanceMeters } from "../domain/geo";
import type { IssueType } from "../domain/issueTypes";

export interface RecentSubmission {
  issueType: IssueType;
  latitude: number;
  longitude: number;
  /** Epoch milliseconds. */
  at: number;
}

export interface LocalDedupePolicy {
  radiusMeters: number;
  windowMs: number;
}

const ONE_HOUR_MS = 60 * 60 * 1000;

/** Per-type duplicate window — same device + type + nearby location. */
export function dedupePolicyFor(issueType: IssueType): LocalDedupePolicy {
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
      return { radiusMeters: 100, windowMs: ONE_HOUR_MS };
  }
}

export const DEFAULT_LOCAL_DEDUPE_POLICY: LocalDedupePolicy = dedupePolicyFor(
  "noise_nuisance",
);

export interface DedupeCandidate {
  issueType: IssueType;
  location: { latitude: number; longitude: number };
}

/**
 * Client-side hint only — submissions are never blocked locally; the server
 * applies the same per-type policy.
 */
export function isLocalDuplicate(
  candidate: DedupeCandidate,
  recent: RecentSubmission[],
  now: number,
  policy?: LocalDedupePolicy,
): boolean {
  const activePolicy = policy ?? dedupePolicyFor(candidate.issueType);
  const cutoff = now - activePolicy.windowMs;
  return recent.some(
    (prior) =>
      prior.issueType === candidate.issueType &&
      prior.at >= cutoff &&
      distanceMeters(candidate.location, {
        latitude: prior.latitude,
        longitude: prior.longitude,
      }) <= activePolicy.radiusMeters,
  );
}

/** Drops submissions older than the policy window. */
export function pruneRecent(
  recent: RecentSubmission[],
  now: number,
  policy: LocalDedupePolicy = DEFAULT_LOCAL_DEDUPE_POLICY,
): RecentSubmission[] {
  const cutoff = now - policy.windowMs;
  return recent.filter((r) => r.at >= cutoff);
}

export function recordSubmission(
  recent: RecentSubmission[],
  candidate: DedupeCandidate,
  now: number,
  policy?: LocalDedupePolicy,
): RecentSubmission[] {
  const activePolicy = policy ?? dedupePolicyFor(candidate.issueType);
  const entry: RecentSubmission = {
    issueType: candidate.issueType,
    latitude: candidate.location.latitude,
    longitude: candidate.location.longitude,
    at: now,
  };
  return pruneRecent([...recent, entry], now, activePolicy);
}
