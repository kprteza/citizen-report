export type ErrorSeverity = "warning" | "error" | "fatal";

export interface ErrorContext {
  /** Feature area, e.g. dashboard, map, location, queue. */
  area: string;
  /** Optional action within the area, e.g. fetchReports, submit. */
  action?: string;
  extra?: Record<string, unknown>;
}

export interface AppErrorRecord {
  id: string;
  message: string;
  name: string;
  stack?: string;
  severity: ErrorSeverity;
  context: ErrorContext;
  timestamp: string;
}
