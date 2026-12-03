import type { TimedApp, TimeoutState } from '../../services/desktop';
import { displayUrl } from './boundaryText';

export interface DailyStatus {
    limitSeconds: number;
    usedSeconds: number;
    leftSeconds: number;
}

export interface BoundaryStatusRow {
    key: string;
    name: string;
    icon: string | null;
    daily: DailyStatus | null;
    // What the current session is doing, or null when the boundary has no session timer.
    session: string | null;
    clock: string | null;
    opensToday: number;
    opensLabel: string;
}

/** "4:05" or "1:02:09": a countdown that ticks every second. */
export function formatClock(totalSeconds: number): string {
    const seconds = Math.max(0, Math.ceil(totalSeconds));
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const rest = String(seconds % 60).padStart(2, '0');
    return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

function daily(limitSeconds: number | undefined, usedSeconds = 0): DailyStatus | null {
    if (!limitSeconds) return null;
    return { limitSeconds, usedSeconds, leftSeconds: Math.max(0, limitSeconds - usedSeconds) };
}

function plural(count: number, word: string): string {
    return `${count} ${word}${count === 1 ? '' : 's'}`;
}

function appSession(app: TimedApp, now: number): Pick<BoundaryStatusRow, 'session' | 'clock'> {
    if (!app.settings?.closeAfterSeconds) return { session: null, clock: null };
    const session = app.session;
    if (!session) return { session: 'No session running', clock: null };
    if (session.state === 'starting') return { session: 'Starting…', clock: null };
    if (session.state === 'paused') return { session: 'Paused', clock: null };
    if (session.state === 'closed') return { session: 'Closed', clock: null };
    if (session.deadline === null || session.deadline <= now) return { session: 'No session running', clock: null };
    return {
        session: app.settings.onTimeUp === 'minimize' ? 'Minimizes in' : 'Closes in',
        clock: formatClock((session.deadline - now) / 1000),
    };
}

function appRow(app: TimedApp, now: number): BoundaryStatusRow {
    const opensToday = app.opensToday ?? 0;
    return {
        key: `app:${app.id}`,
        name: app.name,
        icon: app.icon,
        daily: daily(app.settings?.dailyLimitSeconds, app.usedTodaySeconds),
        ...appSession(app, now),
        opensToday,
        opensLabel: plural(opensToday, 'session'),
    };
}

/**
 * One row per app with an auto-close or daily limit and per site timer: time left today, what
 * the current session is doing, and how many sessions started today. `now` is epoch ms.
 */
export function boundaryStatusRows(state: Pick<TimeoutState, 'apps' | 'urls' | 'browser'>, now: number): BoundaryStatusRow[] {
    const apps = state.apps
        .filter(app => app.settings && (app.settings.closeAfterSeconds || app.settings.dailyLimitSeconds))
        .map(app => appRow(app, now));
    const deadline = state.browser.sessionDeadline;
    const sites = state.urls.map(site => {
        const open = deadline !== null && deadline > now && state.browser.unlockedUrls.includes(site.url);
        const opensToday = site.opensToday ?? 0;
        return {
            key: `site:${site.url}`,
            name: displayUrl(site.url),
            icon: site.icon ?? null,
            daily: daily(site.dailyLimitSeconds, site.usedTodaySeconds),
            session: open ? 'Firefox closes in' : 'Not open',
            clock: open ? formatClock((deadline - now) / 1000) : null,
            opensToday,
            opensLabel: plural(opensToday, 'open'),
        };
    });
    return [...apps, ...sites];
}
