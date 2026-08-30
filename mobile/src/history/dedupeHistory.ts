import type { RecentSubmission } from "../dedupe/localDedupe";
import type { HistoryEntry } from "./types";

/** History rows that should block another report of the same type nearby. */
const DEDUPE_STATUSES: HistoryEntry["status"][] = [
  "accepted",
  "duplicate_discarded",
  "pending_sync",
  "sync_failed",
];

/**
 * Converts cached history into recent submission points for client dedupe.
 * Excludes one entry (e.g. the report currently being flushed).
 */
export function historyToRecentSubmissions(
  entries: HistoryEntry[],
  excludeHistoryId?: string,
): RecentSubmission[] {
  return entries
    .filter((e) => e.id !== excludeHistoryId)
    .filter((e) => DEDUPE_STATUSES.includes(e.status))
    .map((e) => ({
      issueType: e.issueType,
      latitude: e.latitude,
      longitude: e.longitude,
      at: new Date(e.observedAt ?? e.createdAt).getTime(),
    }));
}
