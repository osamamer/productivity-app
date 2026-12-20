import { nudgeService } from '../api/nudgeService';
import { NudgeKind, NudgePreference, NudgeState } from '../../types/Nudge';
import { getAuthCacheScope } from '../utils/authHeaders';
import { keepUnchanged } from '../utils/keepUnchanged';

// Today's nudges, shared by the watcher, Home and Settings.

interface Snapshot {
    scope: string;
    data: NudgeState | null;
}

const EMPTY: Snapshot = { scope: '', data: null };
let state: Snapshot = EMPTY;
const listeners = new Set<() => void>();
// A load that started before a save would bring the old answers back.
let saves = 0;

// Nudges closed on this device stay closed even when saving that failed, until the app reloads.
const closed = new Set<string>();

function closedKey(date: string, kind: NudgeKind): string {
    return `${getAuthCacheScope()}:${date}:${kind}`;
}

function withoutClosed(data: NudgeState): NudgeState {
    if (closed.size === 0) return data;
    return {
        ...data,
        recent: data.recent.map(nudge => (nudge.response === null && closed.has(closedKey(nudge.date, nudge.kind))
            ? { ...nudge, response: 'SKIPPED' }
            : nudge)),
    };
}

function publish(data: NudgeState): void {
    state = { scope: getAuthCacheScope(), data: withoutClosed(data) };
    listeners.forEach(listener => listener());
}

async function saved(request: Promise<NudgeState>): Promise<NudgeState> {
    const data = await request;
    saves += 1;
    publish(data);
    return data;
}

export const nudgeStore = {
    subscribe(listener: () => void): () => void {
        listeners.add(listener);
        return () => listeners.delete(listener);
    },

    snapshot(): Snapshot {
        return state.scope === getAuthCacheScope() ? state : EMPTY;
    },

    async refresh(date: string): Promise<void> {
        const scope = getAuthCacheScope();
        const savesBefore = saves;
        const loaded = await nudgeService.get(date);
        if (scope !== getAuthCacheScope() || savesBefore !== saves) return;
        const current = nudgeStore.snapshot().data;
        const data = current ? keepUnchanged(current, loaded) : loaded;
        if (data !== current) publish(data);
    },

    saveMorning: (date: string, taskId: string | null) => saved(nudgeService.saveMorning(date, taskId)),

    show: (date: string, kind: NudgeKind, subject: string) => saved(nudgeService.show(date, kind, subject)),

    answer: (date: string, kind: NudgeKind, response: string) => saved(nudgeService.answer(date, kind, response)),

    /** Closes a nudge at once and saves that behind it. */
    dismiss(date: string, kind: NudgeKind): void {
        closed.add(closedKey(date, kind));
        const data = nudgeStore.snapshot().data;
        if (data) publish(data);
        nudgeStore.answer(date, kind, 'SKIPPED')
            .catch(error => console.error('Could not save a closed nudge:', error));
    },

    async savePreference(preference: NudgePreference): Promise<void> {
        const result = await nudgeService.savePreference(preference);
        saves += 1;
        const data = nudgeStore.snapshot().data;
        if (data) publish({ ...data, preference: result });
    },
};
