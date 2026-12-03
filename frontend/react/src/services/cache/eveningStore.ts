import { eveningService } from '../api/eveningService';
import { EMPTY_EVENING, EveningEntry, EveningPreference, EveningState } from '../../types/Evening';
import { getAuthCacheScope } from '../utils/authHeaders';
import { keepUnchanged } from '../utils/keepUnchanged';

// The current evening, shared by Home, the day-end question and Settings.

interface Snapshot {
    scope: string;
    data: EveningState | null;
    // Whether the day-end question is on screen.
    checkOpen: boolean;
}

const EMPTY: Snapshot = { scope: '', data: null, checkOpen: false };
let state: Snapshot = EMPTY;
const listeners = new Set<() => void>();
// A load that started before a save would bring the old answers back.
let saves = 0;

function publish(updates: Partial<Snapshot>): void {
    state = { ...eveningStore.snapshot(), ...updates, scope: getAuthCacheScope() };
    listeners.forEach(listener => listener());
}

export const eveningStore = {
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
        const loaded = await eveningService.get(date);
        if (scope !== getAuthCacheScope() || savesBefore !== saves) return;
        const current = eveningStore.snapshot().data;
        const data = current ? keepUnchanged(current, loaded) : loaded;
        if (data !== current) publish({ data });
    },

    async save(date: string, updates: Partial<EveningEntry>): Promise<void> {
        const data = eveningStore.snapshot().data;
        const entry = data?.date === date ? data.evening : null;
        const saved = await eveningService.save(date, { ...EMPTY_EVENING, ...entry, ...updates });
        saves += 1;
        publish({ data: saved });
    },

    /** Marks last night as dealt with, so the morning card goes away. */
    async finishFollowUp(previousDate: string): Promise<void> {
        const data = eveningStore.snapshot().data;
        if (!data?.previous) return;
        const previous = { ...data.previous, followedUp: true };
        await eveningService.save(previousDate, previous);
        saves += 1;
        publish({ data: { ...data, previous } });
    },

    async savePreference(preference: EveningPreference): Promise<void> {
        const saved = await eveningService.savePreference(preference);
        saves += 1;
        const data = eveningStore.snapshot().data;
        if (data) publish({ data: { ...data, preference: saved } });
    },

    setCheckOpen(checkOpen: boolean): void {
        publish({ checkOpen });
    },
};
