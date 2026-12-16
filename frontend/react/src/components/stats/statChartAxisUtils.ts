import {
    getTimeDisplayScale,
    timeDisplayScaleMaximum,
    timeDisplayScaleTicks,
    timeValueFromDisplayScale,
    type TimeStatIdentity,
} from '../../services/utils/statValues';

const MINUTES_PER_DAY = 24 * 60;
const DURATION_TICK_STEPS = [15, 30, 60, 120, 180, 240, 360, 480, 720, 960, 1440];
const TIME_TICK_STEPS = [60, 120, 180, 240, 360];
const TIME_PADDING_MINUTES = 30;
const MINIMUM_TIME_SPAN_MINUTES = 4 * 60;
const MAXIMUM_TIME_TICKS = 6;

export interface ValueAxis {
    minimum: number;
    maximum: number;
    ticks: number[];
}

/**
 * A duration axis from zero with four or so steps that read well as hours and minutes
 * (15m, 30m, 1h, 2h …). The top is at least an hour and always lands on a tick, so the
 * tallest bar never touches the top edge without a label beside it.
 */
export function durationAxis(values: number[], target?: number): ValueAxis {
    const largest = Math.max(60, target ?? 0, ...values.filter(Number.isFinite)) * 1.08;
    const desiredStep = largest / 4;
    const step = DURATION_TICK_STEPS.find(candidate => candidate >= desiredStep)
        ?? Math.ceil(desiredStep / 60) * 60;
    const maximum = Math.max(step, Math.ceil(largest / step) * step);
    return {
        minimum: 0,
        maximum,
        ticks: Array.from({ length: maximum / step + 1 }, (_, index) => index * step),
    };
}

/**
 * The time-of-day axis for a week of times, on the stat's display scale. Sleep and wake-up
 * stats keep their fixed night and morning windows; any other time stat zooms in on the
 * hours its values (and target) fall in, padded and on whole-hour ticks, instead of
 * squeezing a week of mornings into one corner of a 24-hour axis.
 */
export function timeAxis(definition: TimeStatIdentity, values: number[], target?: number): ValueAxis {
    if (getTimeDisplayScale(definition)) {
        return { minimum: 0, maximum: timeDisplayScaleMaximum(definition), ticks: timeDisplayScaleTicks(definition) };
    }
    const shown = [...values, ...(target === undefined ? [] : [target])].filter(Number.isFinite);
    if (shown.length === 0) {
        return { minimum: 0, maximum: MINUTES_PER_DAY, ticks: [0, 6, 12, 18, 24].map(hour => hour * 60) };
    }
    let low = Math.min(...shown) - TIME_PADDING_MINUTES;
    let high = Math.max(...shown) + TIME_PADDING_MINUTES;
    const missing = MINIMUM_TIME_SPAN_MINUTES - (high - low);
    if (missing > 0) {
        low -= missing / 2;
        high += missing / 2;
    }
    const step = TIME_TICK_STEPS.find(candidate => (high - low) / candidate <= MAXIMUM_TIME_TICKS) ?? 360;
    const minimum = Math.max(0, Math.floor(low / step) * step);
    const maximum = Math.min(MINUTES_PER_DAY, Math.ceil(high / step) * step);
    return {
        minimum,
        maximum,
        ticks: Array.from({ length: (maximum - minimum) / step + 1 }, (_, index) => minimum + index * step),
    };
}

/** Where a value sits on an axis, as a percentage from its start. */
export function axisPosition(axis: ValueAxis, value: number): number {
    const span = axis.maximum - axis.minimum;
    if (span <= 0) return 0;
    return Math.max(0, Math.min(100, (value - axis.minimum) / span * 100));
}

/** A short clock label for an axis tick: "8 AM", "12 PM", "6:30 PM". */
export function formatClockTick(definition: TimeStatIdentity, scaleValue: number): string {
    const clock = Math.round(timeValueFromDisplayScale(definition, scaleValue)) % MINUTES_PER_DAY;
    const hours = Math.floor(clock / 60);
    const minutes = clock % 60;
    const hour12 = hours % 12 || 12;
    const period = hours >= 12 ? 'PM' : 'AM';
    return minutes === 0 ? `${hour12} ${period}` : `${hour12}:${String(minutes).padStart(2, '0')} ${period}`;
}
