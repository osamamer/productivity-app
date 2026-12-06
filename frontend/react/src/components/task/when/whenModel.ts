import { format } from 'date-fns';
import { endDateOf, type WhenDraft } from '../../../../../shared/whenDraft.ts';

export {
    describeChange,
    emptyWhenDraft,
    endDateOf,
    REMINDER_PRESETS,
    reminderLabel,
    scheduleOf,
    seriesStartFor,
    whenDraftFromSchedule,
    type ChangeScope,
    type WhenChange,
    type WhenDraft,
} from '../../../../../shared/whenDraft.ts';

/** "Fri 28 Nov, 09:00", with the year when it is not this year. */
export function scheduleLabel(draft: WhenDraft, now = new Date()): string {
    if (!draft.date) return 'No date';
    const date = new Date(`${draft.date}T12:00:00`);
    const dayFormat = date.getFullYear() === now.getFullYear() ? 'EEE d MMM' : 'EEE d MMM yyyy';
    const end = endDateOf(draft);
    if (end) return rangeLabel(draft.date, end, now);
    return `${format(date, dayFormat)}, ${draft.time}`;
}

/** "Mon 7 – Thu 10 Dec" for a range within one month, otherwise both full days. */
export function rangeLabel(startKey: string, endKey: string, now = new Date()): string {
    const start = new Date(`${startKey}T12:00:00`);
    const end = new Date(`${endKey}T12:00:00`);
    const year = end.getFullYear() === now.getFullYear() ? '' : ' yyyy';
    const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
    return `${format(start, sameMonth ? 'EEE d' : `EEE d MMM${start.getFullYear() === end.getFullYear() ? '' : ' yyyy'}`)} – ${format(end, `EEE d MMM${year}`)}`;
}
