import { NO_REPEAT, sameRepeatRule, type RepeatRule } from './repeatRule';

/**
 * What the When popup edits for a task, and what a save changed. Shared by web and mobile so both apply
 * "this occurrence" and "all occurrences" the same way.
 */

export type ChangeScope = 'occurrence' | 'all';

/**
 * `date` is `YYYY-MM-DD` or empty for no date; `time` is `HH:mm`. `endDate` is the last day of a date range
 * (the task may be done on any day from `date` to it), or empty for a one-day task.
 */
export type WhenDraft = {
    date: string;
    endDate: string;
    time: string;
    reminderMinutesBefore: number | null;
    repeat: RepeatRule;
    repeatSubtasks: boolean;
};

export type WhenChange = {
    next: WhenDraft;
    scheduleChanged: boolean;
    reminderChanged: boolean;
    repeatChanged: boolean;
    scheduleScope: ChangeScope;
    reminderScope: ChangeScope;
};

export const REMINDER_PRESETS = [
    { minutes: 0, label: 'At time' },
    { minutes: 15, label: '15 min' },
    { minutes: 60, label: '1 hour' },
    { minutes: 1440, label: '1 day' },
] as const;

const pad = (value: number) => String(value).padStart(2, '0');

/** `HH:mm` a task gets when it is given a day but no time; the account's own choice comes from its preferences. */
export const DEFAULT_TASK_TIME = '10:00';

/** `YYYY-MM-DDTHH:mm:00` for a day at the account's default task time. */
export function atDefaultTaskTime(date: string, defaultTime: string = DEFAULT_TASK_TIME): string {
    return `${date}T${defaultTime}:00`;
}

export function emptyWhenDraft(defaultTime: string = DEFAULT_TASK_TIME): WhenDraft {
    return { date: '', endDate: '', time: defaultTime, reminderMinutesBefore: null, repeat: NO_REPEAT, repeatSubtasks: false };
}

/** Splits a local `YYYY-MM-DDTHH:mm[:ss]` schedule (or any date string) into the popup's date and time. */
export function whenDraftFromSchedule(
    scheduled: string | null | undefined,
    reminderMinutesBefore: number | null | undefined,
    repeat: RepeatRule,
    repeatSubtasks: boolean,
    defaultTime: string = DEFAULT_TASK_TIME,
    endDate: string | null = null,
): WhenDraft {
    let date = '';
    let time = defaultTime;
    const match = scheduled ? /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(scheduled) : null;
    if (match) {
        [, date, time] = match;
    } else if (scheduled) {
        const parsed = new Date(scheduled);
        if (!Number.isNaN(parsed.getTime())) {
            date = `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
            time = `${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
        }
    }
    return {
        date, endDate: date && endDate ? endDate : '', time,
        reminderMinutesBefore: date ? reminderMinutesBefore ?? null : null, repeat, repeatSubtasks,
    };
}

/** `YYYY-MM-DDTHH:mm:00`, or empty when there is no date. */
export function scheduleOf(draft: WhenDraft): string {
    return draft.date ? `${draft.date}T${draft.time || DEFAULT_TASK_TIME}:00` : '';
}

/** The range end to save: empty unless the draft is a dated, non-repeating task ending on a later day. */
export function endDateOf(draft: WhenDraft): string {
    return draft.date && draft.repeat.kind === 'NONE' && draft.endDate > draft.date ? draft.endDate : '';
}

export function describeChange(initial: WhenDraft, next: WhenDraft, scopes: {
    scheduleScope: ChangeScope;
    reminderScope: ChangeScope;
}): WhenChange {
    return {
        next,
        scheduleChanged: scheduleOf(initial) !== scheduleOf(next) || endDateOf(initial) !== endDateOf(next),
        reminderChanged: initial.reminderMinutesBefore !== next.reminderMinutesBefore,
        repeatChanged: !sameRepeatRule(initial.repeat, next.repeat) || initial.repeatSubtasks !== next.repeatSubtasks,
        ...scopes,
    };
}

/** The series start for "all occurrences": a new date moves the series, a time-only change keeps its first date. */
export function seriesStartFor(change: WhenChange, initial: WhenDraft, seriesStartDateTime: string): string {
    const date = change.next.date === initial.date ? seriesStartDateTime.slice(0, 10) : change.next.date;
    return `${date}T${change.next.time}:00`;
}

function amountLabel(minutes: number): string {
    if (minutes % 1440 === 0) return minutes === 1440 ? '1 day' : `${minutes / 1440} days`;
    if (minutes % 60 === 0) return minutes === 60 ? '1 hour' : `${minutes / 60} hours`;
    return `${minutes} min`;
}

/** "15 min before", "At time" or "No reminder"; `short` drops "before". */
export function reminderLabel(minutes: number | null, short = false): string {
    if (minutes === null) return 'No reminder';
    if (minutes === 0) return 'At time';
    return short ? amountLabel(minutes) : `${amountLabel(minutes)} before`;
}
