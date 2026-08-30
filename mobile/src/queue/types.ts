import type { IssueType } from "../domain/issueTypes";

/** A report waiting to sync when the API is unreachable. */
export interface QueuedReport {
  /** Idempotency key — stable across retries. */
  id: string;
  historyEntryId: string;
  issueType: IssueType;
  latitude: number;
  longitude: number;
  note?: string;
  observedAt: string;
  photoBase64?: string;
  photoContentType?: "image/jpeg" | "image/png" | "image/webp";
  queuedAt: string;
}

export const QUEUE_STORAGE_KEY = "citizen-report.queue.v1";

export function parseQueue(raw: string | null): QueuedReport[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isQueuedReport);
  } catch {
    return [];
  }
}

function isQueuedReport(value: unknown): value is QueuedReport {
  if (!value || typeof value !== "object") return false;
  const q = value as QueuedReport;
  return (
    typeof q.id === "string" &&
    typeof q.historyEntryId === "string" &&
    typeof q.issueType === "string" &&
    typeof q.latitude === "number" &&
    typeof q.longitude === "number" &&
    typeof q.observedAt === "string" &&
    typeof q.queuedAt === "string"
  );
}
