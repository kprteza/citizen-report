import type { IssueType } from "../domain/issueTypes";

/** A report as cached locally on the device (Report History tab). */
export interface HistoryEntry {
  id: string;
  issueType: IssueType;
  latitude: number;
  longitude: number;
  note?: string;
  hasPhoto: boolean;
  /** Small JPEG data URI for history list preview. */
  photoThumb?: string;
  /** When the incident was observed (ISO-8601). Used for server correlation. */
  observedAt: string;
  /** When the entry was created on device (ISO-8601). */
  createdAt: string;
  status: "accepted" | "duplicate_discarded" | "pending_sync" | "sync_failed";
  correlated: boolean;
  postUrl?: string;
  /** Hidden from History UI after "clear local cache" (entry kept for dedupe). */
  hidden?: boolean;
}
