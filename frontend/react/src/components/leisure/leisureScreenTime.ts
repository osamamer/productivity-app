import type { UsageApp, UsageSegment } from '../../services/desktop';
import { LEISURE_KINDS, activityIcon } from './activityIcon';

// The screen-time range is refreshed every minute, and its open segment ends at the moment it was
// read, so an app counts as in use if its last segment ended this recently.
const IN_USE_WITHIN_MS = 2 * 60_000;
const MIN_SUGGESTED_MS = 5 * 60_000;

/** Milliseconds of use per app. */
export function timeByApp(segments: UsageSegment[]): Map<string, number> {
    const totals = new Map<string, number>();
    for (const { appId, start, end } of segments) totals.set(appId, (totals.get(appId) ?? 0) + Math.max(0, end - start));
    return totals;
}

/** Milliseconds per activity, from the time of the apps connected to it. */
export function screenTimeByActivity(appMs: Map<string, number>, activityByApp: Record<string, string>): Map<string, number> {
    const totals = new Map<string, number>();
    for (const [appId, ms] of appMs) {
        const activityId = activityByApp[appId];
        if (activityId) totals.set(activityId, (totals.get(activityId) ?? 0) + ms);
    }
    return totals;
}

/** The activity whose app is in use right now, if any. */
export function activityInUse(segments: UsageSegment[], activityByApp: Record<string, string>, now: number): string | null {
    const last = segments.reduce<UsageSegment | null>((latest, segment) => !latest || segment.end > latest.end ? segment : latest, null);
    if (!last || now - last.end > IN_USE_WITHIN_MS) return null;
    return activityByApp[last.appId] ?? null;
}

export interface AppSuggestion {
    app: UsageApp;
    ms: number;
}

/**
 * Apps used today that look like leisure (games, music, video, drawing, ...) and belong to no
 * activity yet, most used first, so one click can turn each into an activity that counts itself.
 */
export function appSuggestions(
    appMs: Map<string, number>,
    apps: Record<string, UsageApp>,
    activityByApp: Record<string, string>,
    count: number,
): AppSuggestion[] {
    return [...appMs]
        .filter(([appId, ms]) => ms >= MIN_SUGGESTED_MS && !activityByApp[appId] && apps[appId])
        .filter(([appId]) => LEISURE_KINDS.has(activityIcon(apps[appId].name).key ?? ''))
        .sort((a, b) => b[1] - a[1])
        .slice(0, count)
        .map(([appId, ms]) => ({ app: apps[appId], ms }));
}
