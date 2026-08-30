import { isLocalDuplicate, type RecentSubmission } from "../dedupe/localDedupe";
import { submitReport, type ReportClientConfig, type SubmitReportRequest } from "../api/reportClient";
import { reportError } from "../errors/reportError";
import { reportQueueStore } from "./reportQueueStore";
import type { QueuedReport } from "./types";

export class NetworkError extends Error {
  constructor(message = "Network request failed") {
    super(message);
    this.name = "NetworkError";
  }
}

export function isNetworkError(err: unknown): boolean {
  if (err instanceof NetworkError) return true;
  if (err instanceof TypeError) return true;
  return err instanceof Error && /network|fetch|failed/i.test(err.message);
}

/** POST with network-error detection (fetch throws on offline). */
export async function submitReportOrThrow(
  config: ReportClientConfig,
  request: SubmitReportRequest,
) {
  try {
    return await submitReport(config, request);
  } catch (err) {
    if (isNetworkError(err)) throw new NetworkError();
    throw err;
  }
}

export interface FlushResult {
  syncedId: string;
  historyEntryId: string;
  status: "accepted" | "duplicate_discarded";
  correlated: boolean;
  postUrl?: string;
  /** True when skipped locally without calling the API. */
  clientDuplicate?: boolean;
}

export interface FlushFailure {
  queueId: string;
  historyEntryId: string;
}

function queueItemToRecent(item: QueuedReport): RecentSubmission {
  return {
    issueType: item.issueType,
    latitude: item.latitude,
    longitude: item.longitude,
    at: new Date(item.observedAt).getTime(),
  };
}

function sortQueueOldestFirst(items: QueuedReport[]): QueuedReport[] {
  return [...items].sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
}

/** Attempts to send every queued report. Removes successful and duplicate items. */
export async function flushReportQueue(
  config: ReportClientConfig,
  deps: {
    submit?: typeof submitReportOrThrow;
    store?: typeof reportQueueStore;
    /** Prior history + already-flushed items in this run — used to skip duplicates. */
    getRecentSubmissions?: (excludeHistoryId: string) => RecentSubmission[];
  } = {},
): Promise<{ synced: FlushResult[]; failed: FlushFailure[] }> {
  const submit = deps.submit ?? submitReportOrThrow;
  const store = deps.store ?? reportQueueStore;
  const items = sortQueueOldestFirst(await store.all());
  const synced: FlushResult[] = [];
  const failed: FlushFailure[] = [];
  const flushedRecent: RecentSubmission[] = [];

  for (const item of items) {
    const now = Date.now();
    const prior = [...(deps.getRecentSubmissions?.(item.historyEntryId) ?? []), ...flushedRecent];

    if (
      isLocalDuplicate(
        { issueType: item.issueType, location: { latitude: item.latitude, longitude: item.longitude } },
        prior,
        now,
      )
    ) {
      await store.remove(item.id);
      synced.push({
        syncedId: item.id,
        historyEntryId: item.historyEntryId,
        status: "duplicate_discarded",
        correlated: false,
        clientDuplicate: true,
      });
      continue;
    }

    try {
      const result = await submit(config, {
        issueType: item.issueType,
        latitude: item.latitude,
        longitude: item.longitude,
        note: item.note,
        observedAt: item.observedAt,
        photoBase64: item.photoBase64,
        photoContentType: item.photoContentType,
      });

      if (result.status === "accepted" || result.status === "duplicate_discarded") {
        await store.remove(item.id);
        synced.push({
          syncedId: item.id,
          historyEntryId: item.historyEntryId,
          status: result.status,
          correlated: !!result.correlation?.correlated,
          postUrl: result.correlation?.postUrl,
        });
        flushedRecent.push(queueItemToRecent(item));
      } else {
        failed.push({ queueId: item.id, historyEntryId: item.historyEntryId });
      }
    } catch (err) {
      if (isNetworkError(err)) break;
      reportError(err, {
        area: "queue",
        action: "flush",
        extra: { queueId: item.id, historyEntryId: item.historyEntryId },
      });
      failed.push({ queueId: item.id, historyEntryId: item.historyEntryId });
    }
  }

  return { synced, failed };
}

export function toQueuedReport(
  item: Omit<QueuedReport, "queuedAt"> & { queuedAt?: string },
): QueuedReport {
  return { ...item, queuedAt: item.queuedAt ?? new Date().toISOString() };
}
