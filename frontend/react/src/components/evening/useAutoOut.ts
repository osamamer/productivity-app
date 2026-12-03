import { useEffect, useState } from 'react';
import { eventService } from '../../services/api/eventService';
import { eveningStore } from '../../services/cache/eveningStore';
import { EveningPreference } from '../../types/Evening';
import { eveningInstant } from './eveningClock';
import { hasLateEvent } from './lateEvent';

const LOOK_AHEAD_MS = 3 * 60 * 60 * 1000;
const AUTO_OUT_KEY = 'claritard:evening-auto-out';

/**
 * Turns "out tonight" on when the calendar runs past bedtime, at most once an evening so that
 * undoing it sticks. Returns true while the calendar is being read.
 *
 * Limitation: only while the app is open in the three hours before the evening starts; otherwise
 * the server still sends its question.
 */
export function useAutoOut({ date, preference, answered }: {
    date: string;
    preference: EveningPreference | undefined;
    answered: boolean;
}): boolean {
    const enabled = preference?.enabled ?? false;
    const startsAt = preference?.startsAt;
    const bedtime = preference?.bedtime;
    const [checkedDate, setCheckedDate] = useState<string | null>(null);

    useEffect(() => {
        if (!enabled || !startsAt || !bedtime || answered) return undefined;
        let cancelled = false;
        const check = async () => {
            try {
                if (window.localStorage.getItem(AUTO_OUT_KEY) === date) return;
                const late = hasLateEvent(await eventService.getEvents(), date, bedtime);
                if (!late || cancelled) return;
                await eveningStore.save(date, { answer: 'OUT' });
                window.localStorage.setItem(AUTO_OUT_KEY, date);
            } catch (error) {
                console.error('Could not check the calendar for a late evening:', error);
            } finally {
                if (!cancelled) setCheckedDate(date);
            }
        };
        const delay = eveningInstant(date, startsAt).getTime() - LOOK_AHEAD_MS - Date.now();
        const timer = window.setTimeout(() => void check(), Math.max(0, delay));
        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [answered, bedtime, date, enabled, startsAt]);

    return enabled && checkedDate !== date;
}
