import type { BoundaryCountdown, TimedApp } from '../../services/desktop';

export const URGENT_SECONDS = 60;

export function secondsLeft(deadline: number, now: number): number {
    return Math.max(0, Math.ceil((deadline - now) / 1000));
}

/** Seconds a counter has left: held still while paused, counting down otherwise. */
export function counterSecondsLeft(countdown: BoundaryCountdown, now: number): number {
    if (countdown.status === 'paused' || countdown.deadline === null) return Math.max(0, Math.ceil((countdown.remainingMs ?? 0) / 1000));
    return secondsLeft(countdown.deadline, now);
}

/** The line above the clock: what happens, and whether the app is minimized or paused. */
export function counterCaption(countdown: BoundaryCountdown): string {
    const verb = countdown.action === 'minimize' ? 'minimizes' : 'closes';
    if (countdown.status === 'paused') return `${countdown.name} · paused while minimized`;
    if (countdown.status === 'minimized') return `${countdown.name} · minimized, ${verb} in`;
    return `${countdown.name} ${verb} in`;
}

/** `m:ss`, or `h:mm:ss` from an hour up. */
export function countdownClock(seconds: number): string {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const rest = String(seconds % 60).padStart(2, '0');
    return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

/** Share of the counter's time still left, 0 to 1. */
export function fractionLeft(seconds: number, totalSeconds: number): number {
    return Math.min(1, Math.max(0, seconds / Math.max(1, totalSeconds)));
}

/** Firefox counters belong to site timers, which have no app icon. */
export function countdownIcon(countdown: BoundaryCountdown, apps: TimedApp[]): string | null {
    return apps.find(app => app.name === countdown.name)?.icon ?? null;
}
