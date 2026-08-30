/** When true, X posts include Google Maps URLs (higher API cost). Default: false. */
export function readXPostIncludeMapLinks(env: Record<string, string | undefined>): boolean {
  const raw = env.X_POST_INCLUDE_MAP_LINKS?.trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes";
}

/** When true, use fake poster + `[testing]` prefix; no live tweets. Default: false. */
export function readXPostTestingMode(env: Record<string, string | undefined>): boolean {
  const raw = env.X_POST_TESTING?.trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes";
}
