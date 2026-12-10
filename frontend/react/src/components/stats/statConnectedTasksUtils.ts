import { format, parseISO } from 'date-fns';
import { StatLinkedSeries, StatLinkedTasks, StatTaskLinkReason } from '../../types/Stats';
import { TaskRecurrenceDay } from '../../types/TaskRecurrence';

const DAY_ORDER: TaskRecurrenceDay[] = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const DAY_SHORT: Record<TaskRecurrenceDay, string> = {
    SUNDAY: 'Sun', MONDAY: 'Mon', TUESDAY: 'Tue', WEDNESDAY: 'Wed', THURSDAY: 'Thu', FRIDAY: 'Fri', SATURDAY: 'Sat',
};

export function describeRepeat(series: StatLinkedSeries): string {
    const interval = series.recurrenceInterval ?? 1;
    switch (series.recurrenceFrequency) {
        case 'DAILY': return 'Every day';
        case 'WEEKLY': return 'Every week';
        case 'MONTHLY': return 'Every month';
        default: {
            const days = DAY_ORDER.filter(day => series.recurrenceDaysOfWeek.includes(day))
                .map(day => DAY_SHORT[day]).join(', ');
            const unit = series.recurrenceUnit === 'DAYS' ? 'day' : series.recurrenceUnit === 'MONTHS' ? 'month' : 'week';
            const every = interval === 1 ? `Every ${unit}` : `Every ${interval} ${unit}s`;
            return days ? `${every} on ${days}` : every;
        }
    }
}

export function linkReasonText(reason: StatTaskLinkReason | null): string {
    switch (reason) {
        case null: return 'Same name, but does not count';
        case 'REPEATING_TASK': return "This stat's repeating task";
        case 'PLANNED': return 'Planned for this stat';
        case 'SAME_NAME': return 'Counts because of its name';
    }
}

export function formatWhen(isoDateTime: string): string {
    return format(parseISO(isoDateTime), 'EEE d MMM, HH:mm');
}

/** Stopped series without anything left to do are history; showing them only adds noise. */
export function visibleSeries(linked: StatLinkedTasks): StatLinkedSeries[] {
    return linked.series.filter(series => series.active || series.upcomingCount > 0);
}

/** Two repeating tasks feeding one stat is almost always an old schedule that was meant to be replaced. */
export function hasCompetingRepeatingTasks(linked: StatLinkedTasks): boolean {
    return visibleSeries(linked).filter(series => series.active).length > 1;
}
