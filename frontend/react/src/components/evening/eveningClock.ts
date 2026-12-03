import { EveningEntry, EveningPreference } from '../../types/Evening';
import { dateKey } from '../../services/utils/taskDate.ts';

// Must stay in step with the backend's EveningSchedule: an evening ends at 05:00, so times before
// that belong to the evening of the day before.
const NIGHT_ENDS_HOUR = 5;
const CHECK_MINUTES_BEFORE_START = 30;
const LANDING_MINUTES_BEFORE_BEDTIME = 45;
const MINUTES_PER_DAY = 24 * 60;

/** `check` is the half hour before the evening, `landing` the last stretch before bedtime and after it. */
export type EveningPhase = 'day' | 'check' | 'evening' | 'landing';

export function eveningDateKey(now: Date): string {
    const date = new Date(now);
    if (now.getHours() < NIGHT_ENDS_HOUR) date.setDate(date.getDate() - 1);
    return dateKey(date);
}

/** Minutes since 05:00, which orders 23:30 before 00:30. */
export function eveningMinute(time: string): number {
    const [hours, minutes] = time.split(':').map(Number);
    return (hours * 60 + minutes - NIGHT_ENDS_HOUR * 60 + MINUTES_PER_DAY) % MINUTES_PER_DAY;
}

function minuteNow(now: Date): number {
    return eveningMinute(`${now.getHours()}:${now.getMinutes()}`);
}

export function eveningPhase(preference: EveningPreference | undefined, now: Date): EveningPhase {
    if (!preference?.enabled) return 'day';
    const minute = minuteNow(now);
    const start = eveningMinute(preference.startsAt);
    if (minute >= Math.max(start, eveningMinute(preference.bedtime) - LANDING_MINUTES_BEFORE_BEDTIME)) return 'landing';
    if (minute >= start) return 'evening';
    return minute >= start - CHECK_MINUTES_BEFORE_START ? 'check' : 'day';
}

/** Time since the evening started, such as "2 h 45 min". */
export function timeToYourself(preference: EveningPreference, now: Date): string {
    const minutes = Math.max(0, minuteNow(now) - eveningMinute(preference.startsAt));
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    if (hours === 0) return `${rest} min`;
    return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** The instant a wall-clock time falls on in the evening of `date`. */
export function eveningInstant(date: string, time: string): Date {
    const [hours, minutes] = time.split(':').map(Number);
    const instant = new Date(`${date}T00:00:00`);
    instant.setDate(instant.getDate() + (hours < NIGHT_ENDS_HOUR ? 1 : 0));
    instant.setHours(hours, minutes);
    return instant;
}

export function wasLate(evening: EveningEntry): boolean {
    return evening.answer === 'OUT' || evening.landing === 'LONGER';
}
