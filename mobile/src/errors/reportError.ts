import { normalizeError } from "./normalizeError";
import type { AppErrorRecord, ErrorContext, ErrorSeverity } from "./types";

export const LOG_PREFIX = "[citizen-error]";
const MAX_STORED = 25;

const pendingReports: AppErrorRecord[] = [];
let nextId = 1;

function makeId(): string {
  return `err-${Date.now()}-${nextId++}`;
}

function store(record: AppErrorRecord): void {
  pendingReports.push(record);
  while (pendingReports.length > MAX_STORED) pendingReports.shift();
}

function logToConsole(record: AppErrorRecord): void {
  const label = `${record.context.area}${record.context.action ? `/${record.context.action}` : ""}`;
  const headline = `${LOG_PREFIX} ${label}: ${record.message}`;
  const payload = {
    id: record.id,
    severity: record.severity,
    name: record.name,
    message: record.message,
    context: record.context,
    stack: record.stack,
    timestamp: record.timestamp,
  };

  // Always log — Expo Metro shows LOG reliably; ERROR can be filtered on some setups.
  console.log(headline, payload);
  if (record.severity === "warning") {
    console.warn(headline, payload);
  } else {
    console.error(headline, payload);
    if (record.stack) console.error(record.stack);
  }
}

/**
 * Central error reporter. Always logs to Metro, keeps a small in-memory queue
 * for a future server upload endpoint.
 *
 * Note: native Android/iOS crashes (e.g. react-native-maps NPE) never reach JS —
 * use `adb logcat *:E` on Android to see those.
 */
export function reportError(
  err: unknown,
  context: ErrorContext,
  severity: ErrorSeverity = "error",
): AppErrorRecord {
  const error = normalizeError(err);
  const record: AppErrorRecord = {
    id: makeId(),
    message: error.message || "Unknown error",
    name: error.name || "Error",
    stack: error.stack,
    severity,
    context,
    timestamp: new Date().toISOString(),
  };

  store(record);
  logToConsole(record);
  return record;
}

/** Errors queued locally; not sent until a backend endpoint exists. */
export function getPendingErrorReports(): readonly AppErrorRecord[] {
  return pendingReports;
}

export function clearPendingErrorReports(): void {
  pendingReports.length = 0;
}

/** Stub for future POST /api/v1/client-errors (or similar). */
export async function sendErrorReportsToServer(): Promise<{ sent: number }> {
  return { sent: 0 };
}
