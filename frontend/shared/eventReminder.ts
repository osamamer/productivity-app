/** A repeating event has one reminder for the series; single dates may have their own. Shared by web and mobile. */

export type EventReminders = {
    reminderMinutesBefore: number | null;
    occurrenceReminders?: { occurrenceKey: string; minutesBefore: number | null }[] | null;
};

// The server writes instants without a zero millisecond part, so they are compared as times.
const comparable = (key: string) => key.startsWith('instant:') ? String(Date.parse(key.slice('instant:'.length))) : key;

/** The reminder of the date named by `occurrenceKey`; without one, the series reminder. */
export function reminderForDate(event: EventReminders, occurrenceKey?: string | null): number | null {
    const own = occurrenceKey
        ? event.occurrenceReminders?.find(reminder => comparable(reminder.occurrenceKey) === comparable(occurrenceKey))
        : undefined;
    return own ? own.minutesBefore : event.reminderMinutesBefore;
}
