import { useEffect, useSyncExternalStore } from 'react';
import { nudgeStore } from '../services/cache/nudgeStore';
import { NudgeState } from '../types/Nudge';
import { useAppRefresh } from './useAppRefresh';

/** The nudges of `date`, or null until they are loaded. */
export function useNudges(date: string): NudgeState | null {
    const { data } = useSyncExternalStore(nudgeStore.subscribe, nudgeStore.snapshot);
    const refresh = () => {
        nudgeStore.refresh(date).catch(error => console.error('Could not load nudges:', error));
    };
    useEffect(refresh, [date]);
    useAppRefresh(refresh);
    return data?.date === date ? data : null;
}
