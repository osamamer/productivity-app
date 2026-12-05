// Pure rules for the leisure home: how much time each activity got, and how a running clock reads.
// Times are epoch milliseconds.
import { type ActivitySession, sessionSpanWithin } from '../../types/ActivitySession.ts';
import { coveredMs, type TimeInterval } from '../day/dayTimelineLayout.ts';

export interface ActivityTime {
    // Null groups timers that were not started for an activity.
    activityId: string | null;
    ms: number;
}

interface ActivitySpan extends TimeInterval {
    activityId: string | null;
}

function timerSpans(sessions: ActivitySession[], window: TimeInterval, now: number): ActivitySpan[] {
    return sessions.flatMap(session => {
        const span = sessionSpanWithin(session, window.start, window.end, now);
        return span ? [{ ...span, activityId: session.activityId }] : [];
    });
}

function coveredByActivity(spans: ActivitySpan[]): Map<string | null, number> {
    const byActivity = new Map<string | null, TimeInterval[]>();
    for (const span of spans) byActivity.set(span.activityId, [...(byActivity.get(span.activityId) ?? []), span]);
    return new Map([...byActivity].map(([activityId, intervals]) => [activityId, coveredMs(intervals)]));
}

/**
 * Timed milliseconds per activity within the window (usually today), longest first. A running
 * timer counts up to now, and a timer started before the window counts only its part inside it.
 */
export function timeByActivity(sessions: ActivitySession[], window: TimeInterval, now: number): ActivityTime[] {
    return [...coveredByActivity(timerSpans(sessions, window, now))]
        .map(([activityId, ms]) => ({ activityId, ms }))
        .filter(total => total.ms > 0)
        .sort((a, b) => b.ms - a.ms);
}

/**
 * Milliseconds per activity within the window, from its timers and the apps connected to it
 * together. Time when a timer ran while a connected app was in use counts once.
 */
export function leisureTimeByActivity(
    sessions: ActivitySession[],
    segments: (TimeInterval & { appId: string })[],
    activityByApp: Record<string, string>,
    window: TimeInterval,
    now: number,
): Map<string, number> {
    const until = Math.min(window.end, now);
    const appSpans = segments.flatMap(({ appId, start, end }): ActivitySpan[] => {
        const activityId = activityByApp[appId];
        const clippedStart = Math.max(start, window.start);
        const clippedEnd = Math.min(end, until);
        return activityId && clippedEnd > clippedStart ? [{ activityId, start: clippedStart, end: clippedEnd }] : [];
    });
    const totals = new Map<string, number>();
    for (const [activityId, ms] of coveredByActivity([...timerSpans(sessions, window, now), ...appSpans])) {
        if (activityId) totals.set(activityId, ms);
    }
    return totals;
}

/** "12:05" or "1:02:05": a running clock reads better with seconds. */
export function formatClock(ms: number): string {
    const totalSeconds = Math.max(0, Math.floor(ms / 1000));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const pad = (value: number) => String(value).padStart(2, '0');
    return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}
