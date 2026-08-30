import type { GeoPoint } from "../../domain/geo.js";

/**
 * Dead code — not imported by the posting pipeline. Re-wire when official
 * @-mentions (prefectural police, etc.) are enabled at go-live.
 */

export interface PoliceDirectory {
  handleFor(point: GeoPoint): Promise<string | null>;
}

/** Appends a trailing X handle when present, e.g. ` @MPD_koho`. */
export function formatPoliceMention(handle: string | null): string {
  return handle ? ` ${handle}` : "";
}

/** Fixed handle resolver for unit tests when mentions are re-enabled. */
export class StaticPoliceDirectory implements PoliceDirectory {
  constructor(private readonly handle: string | null) {}

  async handleFor(_point: GeoPoint): Promise<string | null> {
    return this.handle;
  }
}
