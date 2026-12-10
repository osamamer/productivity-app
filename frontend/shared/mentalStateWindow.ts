/**
 * How long a mental state check-in counts as the current state, everywhere it is shown. Must
 * match CURRENT_MENTAL_STATE_WINDOW in the backend's NotificationService, which skips a
 * check-up notification while a check-in is still current.
 */
export const CURRENT_MENTAL_STATE_WINDOW_MS = 2 * 60 * 60 * 1000;

/** The server stamps a check-in, so a device clock a little behind it must not read it as from the future. */
const CLOCK_SKEW_TOLERANCE_MS = 2 * 60 * 1000;

/** Whether a check-in recorded at `recordedAt` (ISO) still counts as the current state at `now`. */
export function isCurrentMentalState(recordedAt: string | null | undefined, now = Date.now()): boolean {
    if (!recordedAt) return false;
    const recordedAtMs = Date.parse(recordedAt);
    const ageMs = now - recordedAtMs;
    return Number.isFinite(recordedAtMs) && ageMs >= -CLOCK_SKEW_TOLERANCE_MS && ageMs <= CURRENT_MENTAL_STATE_WINDOW_MS;
}
