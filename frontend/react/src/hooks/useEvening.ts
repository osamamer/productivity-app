import { useEffect, useState, useSyncExternalStore } from 'react';
import { eveningDateKey, eveningPhase } from '../components/evening/eveningClock';
import { eveningStore } from '../services/cache/eveningStore';
import { useAppRefresh } from './useAppRefresh';

const CLOCK_CHECK_MS = 10_000;

function refresh(date: string): void {
    eveningStore.refresh(date).catch(error => console.error('Could not load the evening:', error));
}

/** The current evening and its phase. Re-renders when the phase changes, not on every clock check. */
export function useEvening() {
    const { data, checkOpen } = useSyncExternalStore(eveningStore.subscribe, eveningStore.snapshot);
    const [date, setDate] = useState(() => eveningDateKey(new Date()));
    const preference = data?.preference;
    const [, setPhase] = useState(() => eveningPhase(preference, new Date()));

    useEffect(() => {
        const update = () => {
            const now = new Date();
            setDate(eveningDateKey(now));
            setPhase(eveningPhase(preference, now));
        };
        update();
        const timer = window.setInterval(update, CLOCK_CHECK_MS);
        return () => window.clearInterval(timer);
    }, [preference]);

    useEffect(() => refresh(date), [date]);
    useAppRefresh(() => refresh(eveningDateKey(new Date())));

    const current = data?.date === date ? data : null;
    return {
        date,
        phase: eveningPhase(current?.preference, new Date()),
        preference: current?.preference,
        evening: current?.evening ?? null,
        previous: current?.previous ?? null,
        checkOpen,
    };
}
