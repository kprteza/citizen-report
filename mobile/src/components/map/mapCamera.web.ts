const FLIGHT_PAD_MS = 160;

let flightEndsAt = 0;
let inFlightMoves = 0;

function armFlightTimer(durationSec: number): void {
  flightEndsAt = Date.now() + durationSec * 1000 + FLIGHT_PAD_MS;
}

/** @deprecated Use markMapFlightStart — kept for hot-reload bundles. */
export function beginMapFlight(durationSec: number): void {
  markMapFlightStart(durationSec);
}

/** Mark a programmatic fly/fit in progress (suppress clamp snaps until it ends). */
export function markMapFlightStart(durationSec: number): void {
  inFlightMoves += 1;
  armFlightTimer(durationSec);
}

export function markMapFlightEnd(): void {
  inFlightMoves = Math.max(0, inFlightMoves - 1);
}

export function mapFlightActive(): boolean {
  return inFlightMoves > 0 || Date.now() < flightEndsAt;
}

const WHEEL_ZOOM_GRACE_MS = 280;

let wheelZoomUntil = 0;

/** Trackpad / wheel zoom in progress — suppress snap-back until inertia settles. */
export function markWheelZoomActivity(): void {
  wheelZoomUntil = Date.now() + WHEEL_ZOOM_GRACE_MS;
}

export function wheelZoomActive(): boolean {
  return Date.now() < wheelZoomUntil;
}

export const MAP_FLY_DURATION_SEC = 0.72;
export const MAP_SNAP_DURATION_SEC = 0.45;