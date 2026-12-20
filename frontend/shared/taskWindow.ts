/**
 * A task with a date range may be done on any day from its scheduled date to `scheduledEndDate`. It belongs to
 * every day of that window until it is done, and is late only after the last day. Shared by web and mobile.
 */

export type WindowedTask = {
    scheduledPerformDateTime: string | null;
    scheduledEndDate?: string | null;
    completed: boolean;
    completionDateTime?: string | null;
};

const dayOf = (dateTime: string | null | undefined) => (dateTime ?? '').slice(0, 10);

/** The window's first and last `YYYY-MM-DD`, or null for a task without a range. */
export function taskWindow(task: WindowedTask): { start: string; end: string } | null {
    const start = dayOf(task.scheduledPerformDateTime);
    const end = task.scheduledEndDate ?? '';
    return start && end > start ? { start, end } : null;
}

/**
 * Whether a ranged task belongs to `dayKey`: any day of its window while open; once done, only the day it was
 * done (clamped into the window, so a task finished early or late stays on its first or last day).
 */
export function windowCoversDay(task: WindowedTask, dayKey: string): boolean {
    const window = taskWindow(task);
    if (!window || dayKey < window.start || dayKey > window.end) return false;
    if (!task.completed) return true;
    const doneOn = dayOf(task.completionDateTime) || window.start;
    const shownOn = doneOn < window.start ? window.start : doneOn > window.end ? window.end : doneOn;
    return dayKey === shownOn;
}

/** The days of a ranged task's window it belongs to, kept within `from`..`to` (both included). */
export function windowDays(task: WindowedTask, from: string, to: string): string[] {
    const window = taskWindow(task);
    if (!window) return [];
    const last = window.end < to ? window.end : to;
    const days: string[] = [];
    const day = new Date(`${window.start > from ? window.start : from}T12:00:00Z`);
    for (let key = day.toISOString().slice(0, 10); key <= last; key = day.toISOString().slice(0, 10)) {
        if (windowCoversDay(task, key)) days.push(key);
        day.setUTCDate(day.getUTCDate() + 1);
    }
    return days;
}

/**
 * Whether a ranged task is still open on `dayKey` with later days of its window to come: it may be
 * done that day but does not have to be, so it does not keep the day from being done.
 */
export function windowWaitsOn(task: WindowedTask, dayKey: string): boolean {
    const window = taskWindow(task);
    return Boolean(window) && !task.completed && dayKey >= window!.start && dayKey < window!.end;
}

/** Days of the window left from `dayKey`, counting it: 1 on the last day. */
export function windowDaysLeft(task: WindowedTask, dayKey: string): number {
    const window = taskWindow(task);
    if (!window) return 0;
    const ms = Date.parse(`${window.end}T12:00:00Z`) - Date.parse(`${dayKey}T12:00:00Z`);
    return Math.max(0, Math.round(ms / 86_400_000) + 1);
}

/** Length of the window in days, both ends counted. */
export function windowLength(task: WindowedTask): number {
    const window = taskWindow(task);
    return window ? windowDaysLeft(task, window.start) : 1;
}
