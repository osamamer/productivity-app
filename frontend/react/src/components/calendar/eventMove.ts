import { addDays, differenceInCalendarDays } from 'date-fns';
import type { CalendarEvent, CalendarEventInput, CalendarEventOccurrenceMoveInput } from '../../types/CalendarEvent';
import { sortWeekdays, WEEKDAYS, type Weekday } from '../../../../shared/repeatRule.ts';
import { calendarEventInputWithMove, calendarEventMoveInput } from './monthCalendarItems';

/** For a repeating event: does a move apply to the date that was dragged, or to every date. */
export type MoveScope = 'occurrence' | 'all';

export interface TimeSpan {
    start: Date;
    /** Exclusive; for an all-day event the day after its last day. */
    end: Date;
}

/** What to send: the whole event rewritten, or one date of a repeating event moved. */
export type EventMove =
    | { kind: 'event'; input: CalendarEventInput }
    | { kind: 'occurrence'; move: CalendarEventOccurrenceMoveInput };

export function isRepeatingEvent(event: Pick<CalendarEvent, 'recurrenceFrequency'>): boolean {
    return (event.recurrenceFrequency ?? 'NONE') !== 'NONE';
}

/** Moves each weekday of a "these days of the week" rule by the same number of days as the event. */
export function shiftWeekdays(days: Weekday[] | null | undefined, dayShift: number): Weekday[] | null {
    if (!days) return null;
    const shift = ((dayShift % 7) + 7) % 7;
    return sortWeekdays(days.map(day => WEEKDAYS[(WEEKDAYS.indexOf(day) + shift) % 7]));
}

function seriesStart(event: CalendarEvent): Date | null {
    if (event.allDay) return event.startDate ? new Date(`${event.startDate}T00:00:00`) : null;
    return event.startTime ? new Date(event.startTime) : null;
}

/**
 * The change that moves or stretches one shown occurrence of `event` from `occurrence` to `target`.
 * A one-off event is rewritten. For a repeating one, `occurrence` scope moves only that date; `all`
 * moves the series by the same number of days (its weekdays too) to the new time of day and length.
 */
export function planEventMove(event: CalendarEvent, occurrence: TimeSpan, target: TimeSpan, scope: MoveScope): EventMove | null {
    const move = calendarEventMoveInput(event.allDay, target.start, target.end);
    if (!move) return null;
    if (!isRepeatingEvent(event)) return { kind: 'event', input: calendarEventInputWithMove(event, move) };
    if (scope === 'occurrence') return { kind: 'occurrence', move };

    const first = seriesStart(event);
    if (!first) return null;
    const dayShift = differenceInCalendarDays(target.start, occurrence.start);
    const start = addDays(first, dayShift);
    let end: Date;
    if (event.allDay) {
        end = addDays(start, Math.max(1, differenceInCalendarDays(target.end, target.start)));
    } else {
        start.setHours(target.start.getHours(), target.start.getMinutes(), 0, 0);
        end = new Date(start.getTime() + (target.end.getTime() - target.start.getTime()));
    }
    const seriesMove = calendarEventMoveInput(event.allDay, start, end);
    if (!seriesMove) return null;
    return {
        kind: 'event',
        input: {
            ...calendarEventInputWithMove(event, seriesMove),
            recurrenceDaysOfWeek: shiftWeekdays(event.recurrenceDaysOfWeek, dayShift),
        },
    };
}
