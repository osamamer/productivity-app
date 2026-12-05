import { activitySessionService } from '../api/activitySessionService';
import { ActivitySession, StartActivitySessionInput } from '../../types/ActivitySession';
import { getAuthCacheScope } from '../utils/authHeaders';
import { keepUnchanged } from '../utils/keepUnchanged';
import { dayOverviewResource } from './dayOverviewCache';

// The one running activity timer, shared by Home's Leisure view, the side nav and the countdown alert.
// A countdown ends itself at its end (the server records it so), so the store drops it then too.

interface State {
    scope: string;
    loaded: boolean;
    current: ActivitySession | null;
}

let state: State = { scope: '', loaded: false, current: null };
let request: Promise<void> | null = null;
let endTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
const finishListeners = new Set<(session: ActivitySession) => void>();

/** Milliseconds until a running countdown reaches its end, or null for anything else. */
export function msUntilCountdownEnds(session: ActivitySession | null, now: number): number | null {
    if (!session?.active || session.paused || !session.targetEndAt) return null;
    const end = Date.parse(session.targetEndAt);
    return Number.isFinite(end) ? end - now : null;
}

function finishCountdown(session: ActivitySession): void {
    finishListeners.forEach(listener => listener(session));
    if (state.current?.id === session.id) {
        publish(null);
        dayOverviewResource.expireAll();
    }
}

function scheduleEnd(current: ActivitySession | null): void {
    if (endTimer !== null) clearTimeout(endTimer);
    endTimer = null;
    const remaining = msUntilCountdownEnds(current, Date.now());
    if (current && remaining !== null) endTimer = setTimeout(() => finishCountdown(current), Math.max(0, remaining));
}

function publish(current: ActivitySession | null): void {
    const kept = current && state.current ? keepUnchanged(state.current, current) : current;
    if (state.loaded && kept === state.current && state.scope === getAuthCacheScope()) return;
    state = { scope: getAuthCacheScope(), loaded: true, current: kept };
    scheduleEnd(kept);
    listeners.forEach(listener => listener());
}

/** Any change to timers changes the day's "Did" lane, so day views refetch. */
function changed(current: ActivitySession | null): ActivitySession | null {
    publish(current?.active ? current : null);
    dayOverviewResource.expireAll();
    return current;
}

const EMPTY: State = { scope: '', loaded: false, current: null };

export const activityTimerStore = {
    subscribe(listener: () => void): () => void {
        listeners.add(listener);
        return () => listeners.delete(listener);
    },

    /** Called once when a running countdown reaches its end while the app is open. */
    onCountdownFinished(listener: (session: ActivitySession) => void): () => void {
        finishListeners.add(listener);
        return () => finishListeners.delete(listener);
    },

    snapshot(): State {
        return state.scope === getAuthCacheScope() ? state : EMPTY;
    },

    refresh(): Promise<void> {
        if (request) return request;
        const scope = getAuthCacheScope();
        request = activitySessionService.getCurrent()
            .then(current => {
                if (scope === getAuthCacheScope()) publish(current);
            })
            .finally(() => { request = null; });
        return request;
    },

    async start(input: StartActivitySessionInput): Promise<ActivitySession> {
        return changed(await activitySessionService.start(input)) as ActivitySession;
    },

    async pause(session: ActivitySession): Promise<void> {
        publish({ ...session, paused: true, pausedAt: new Date().toISOString() });
        try {
            changed(await activitySessionService.pause(session.id));
        } catch (error) {
            publish(session);
            throw error;
        }
    },

    async resume(session: ActivitySession): Promise<void> {
        changed(await activitySessionService.resume(session.id));
    },

    async end(session: ActivitySession): Promise<void> {
        publish(null);
        try {
            changed(await activitySessionService.end(session.id));
        } catch (error) {
            publish(session);
            throw error;
        }
    },
};
