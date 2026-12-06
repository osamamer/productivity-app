import { eachDayOfInterval, format, getDay, parseISO } from 'date-fns';
import { timeValueToScale, type TimeStatIdentity } from '../../services/utils/statValues';

export type DayGridCell = { date: string; value: number | undefined } | null;

// Within this many minutes of the usual time a day reads as usual, not earlier or later.
const USUAL_TIME_MARGIN_MINUTES = 20;
// At this many minutes away from usual a day gets the strongest earlier or later tint.
const FULL_TIME_TINT_MINUTES = 120;

/** Days from `from` to `to` (ISO dates) laid out in weeks that start on Sunday, padded with nulls. */
export function dayGridWeeks(from: string, to: string, values: Map<string, number>): DayGridCell[][] {
    const days = eachDayOfInterval({ start: parseISO(from), end: parseISO(to) });
    const cells: DayGridCell[] = [
        ...Array<DayGridCell>(getDay(days[0])).fill(null),
        ...days.map(day => {
            const date = format(day, 'yyyy-MM-dd');
            return { date, value: values.get(date) };
        }),
    ];
    while (cells.length % 7 !== 0) cells.push(null);
    const weeks: DayGridCell[][] = [];
    for (let index = 0; index < cells.length; index += 7) weeks.push(cells.slice(index, index + 7));
    return weeks;
}

/** How full a duration day looks, 0 to 1, against the longest day shown. */
export function durationIntensity(value: number, values: number[]): number {
    const longest = Math.max(0, ...values);
    return longest > 0 ? Math.max(0, Math.min(1, value / longest)) : 0;
}

function median(sorted: number[]): number {
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * How much earlier (negative) or later (positive) than usual a time day is, from -1 to 1. Usual
 * is the median of the days shown, on the stat's own scale so a bedtime after midnight counts
 * as later, not earlier. Days within a few minutes of usual are 0.
 */
export function timeShift(definition: TimeStatIdentity, value: number, values: number[]): number {
    if (values.length < 2) return 0;
    const usual = median(values.map(item => timeValueToScale(definition, item)).sort((a, b) => a - b));
    const difference = timeValueToScale(definition, value) - usual;
    if (Math.abs(difference) <= USUAL_TIME_MARGIN_MINUTES) return 0;
    return Math.max(-1, Math.min(1, difference / FULL_TIME_TINT_MINUTES));
}
