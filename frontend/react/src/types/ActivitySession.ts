/** Time actually spent on an activity, timed from Home's Leisure view (not a pomodoro). */
export interface ActivitySession {
    id: string;
    activityId: string | null;
    // The planned chunk it was started from, if any.
    eventId: string | null;
    title: string;
    startedAt: string;
    endedAt: string | null;
    pausedAt: string | null;
    pausedMillis: number;
    // Set for a countdown.
    targetEndAt: string | null;
    elapsedSeconds: number;
    active: boolean;
    paused: boolean;
}

export interface StartActivitySessionInput {
    activityId?: string | null;
    eventId?: string | null;
    title?: string;
    targetEndAt?: string | null;
}

/**
 * Milliseconds spent so far, without pauses, worked out locally so the clock can tick. A running
 * countdown stops at its end, where the server ends it.
 */
export function sessionElapsedMs(session: ActivitySession, now: number): number {
    const start = Date.parse(session.startedAt);
    const target = session.targetEndAt ? Date.parse(session.targetEndAt) : Infinity;
    const until = session.endedAt ? Date.parse(session.endedAt) : session.pausedAt ? Date.parse(session.pausedAt) : Math.min(now, target);
    return Math.max(0, until - start - session.pausedMillis);
}

/**
 * Milliseconds of a session that fall within [from, to), counting no further than `now`, so a
 * timer left running since yesterday adds only today's part to today.
 *
 * Limitation: the server keeps only the pause total, so the counted time is taken to run unbroken
 * from the start; a long pause can move some of it into the wrong day.
 */
export function sessionSpanWithin(session: ActivitySession, from: number, to: number, now: number): { start: number; end: number } | null {
    const start = Date.parse(session.startedAt);
    if (!Number.isFinite(start)) return null;
    const clippedStart = Math.max(start, from);
    const clippedEnd = Math.min(start + sessionElapsedMs(session, now), to, now);
    return clippedEnd > clippedStart ? { start: clippedStart, end: clippedEnd } : null;
}

export function sessionMsWithin(session: ActivitySession, from: number, to: number, now: number): number {
    const span = sessionSpanWithin(session, from, to, now);
    return span ? span.end - span.start : 0;
}
