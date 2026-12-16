import { activitySessionService } from '../api/activitySessionService';
import { eventService } from '../api/eventService';
import { desktopTimeouts, desktopUsage, type ClassifiedScreenSpan, type TimeoutState } from '../desktop';
import { getAuthCacheScope } from '../utils/authHeaders';
import { ActivitySession } from '../../types/ActivitySession';
import { CalendarEvent } from '../../types/CalendarEvent';
import { REPORT_PERIODS, reportWindow, type ReportPeriod } from '../../components/wellbeing/screenTimeReportData';
import { RevalidatingResource } from './revalidatingResource';
import {
    SCREEN_STATUS_KEY,
    screenStatusResource,
    screenTotalsResource,
    STATUS_FRESH_MS,
    TOTALS_FRESH_MS,
} from './screenTimeCache';

const KEEP_MS = 24 * 60 * 60 * 1000;

export const wellbeingEventsResource = new RevalidatingResource<CalendarEvent[]>({ keepMs: KEEP_MS, maxEntries: 2 });
export const wellbeingSessionsResource = new RevalidatingResource<ActivitySession[]>({ keepMs: KEEP_MS, maxEntries: 8 });
export const wellbeingClassifiedScreenResource = new RevalidatingResource<ClassifiedScreenSpan[]>({ keepMs: KEEP_MS, maxEntries: 8 });
export const timeoutStateResource = new RevalidatingResource<TimeoutState>({ keepMs: KEEP_MS, maxEntries: 1 });

export const TIMEOUT_STATE_KEY = 'state';

function warmPeriod(period: ReportPeriod, scope: string, assignmentKey: string | null, screenEnabled: boolean): Promise<void> {
    const window = reportWindow(period, new Date());
    const from = window.from.getTime();
    const to = window.to.getTime();
    const tasks: Promise<unknown>[] = [];

    const sessionsKey = `${scope}:${from}:${to}`;
    if (!wellbeingSessionsResource.isFresh(sessionsKey, TOTALS_FRESH_MS)) {
        tasks.push(wellbeingSessionsResource.refresh(sessionsKey, () => activitySessionService.getBetween(new Date(from), new Date(to))));
    }

    const getDailyTotals = desktopUsage?.getDailyTotals;
    if (screenEnabled && getDailyTotals) {
        const totalsKey = `${from}:${to}`;
        if (!screenTotalsResource.isFresh(totalsKey, TOTALS_FRESH_MS)) {
            tasks.push(screenTotalsResource.refresh(totalsKey, () => getDailyTotals(from, to)));
        }
    }

    const getActivityTime = desktopUsage?.getActivityTime;
    if (screenEnabled && getActivityTime && assignmentKey) {
        const classifiedKey = `${scope}:${from}:${to}:${assignmentKey}`;
        if (!wellbeingClassifiedScreenResource.isFresh(classifiedKey, TOTALS_FRESH_MS)) {
            tasks.push(wellbeingClassifiedScreenResource.refresh(classifiedKey, () => getActivityTime(from, to)));
        }
    }

    return Promise.allSettled(tasks).then(() => {});
}

/**
 * Prefetches Digital Wellbeing & Boundaries data into the shared revalidating caches so
 * opening Wellbeing / Report / Boundaries renders immediately and updates in place.
 */
export function warmWellbeingData({ allPeriods = false }: { allPeriods?: boolean } = {}): void {
    const scope = getAuthCacheScope();
    const eventsKey = `${scope}:events`;

    if (!wellbeingEventsResource.isFresh(eventsKey, TOTALS_FRESH_MS)) {
        void wellbeingEventsResource.refresh(eventsKey, () => eventService.getEvents(true)).catch(() => {});
    }

    const timeouts = desktopTimeouts;
    if (timeouts && !timeoutStateResource.isFresh(TIMEOUT_STATE_KEY, TOTALS_FRESH_MS)) {
        void timeoutStateResource.refresh(TIMEOUT_STATE_KEY, () => timeouts.getState()).catch(() => {});
    }

    const usage = desktopUsage;
    const statusPromise = usage
        ? (screenStatusResource.isFresh(SCREEN_STATUS_KEY, STATUS_FRESH_MS)
            ? Promise.resolve(screenStatusResource.peek(SCREEN_STATUS_KEY)?.value ?? null)
            : screenStatusResource.refresh(SCREEN_STATUS_KEY, () => usage.getStatus()).catch(() => null))
        : Promise.resolve(null);

    void statusPromise.then(async status => {
        const screenEnabled = Boolean(status?.settings.enabled);
        const activityByApp = status?.settings.activityByApp;
        const assignmentKey = activityByApp && Object.keys(activityByApp).length
            ? JSON.stringify(activityByApp)
            : null;

        // Warm 1W first so the default Report view is ready immediately, then warm longer periods.
        await warmPeriod('week', scope, assignmentKey, screenEnabled);
        if (!allPeriods) return;
        for (const option of REPORT_PERIODS) {
            if (option.value === 'week') continue;
            await warmPeriod(option.value, scope, assignmentKey, screenEnabled);
        }
    });
}
