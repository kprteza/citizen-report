/** Coerce unknown thrown values into a standard Error. */
export function normalizeError(err: unknown): Error {
  if (err instanceof Error) return err;
  if (typeof err === "string") return new Error(err);
  if (typeof err === "object" && err !== null && "message" in err) {
    return new Error(String((err as { message: unknown }).message));
  }
  return new Error(String(err));
}

/** User-facing message from any thrown value. */
export function errorMessage(err: unknown, fallback = "Unknown error"): string {
  const normalized = normalizeError(err);
  return normalized.message || fallback;
}
