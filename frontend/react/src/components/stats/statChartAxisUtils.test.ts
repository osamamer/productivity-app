import { describe, expect, it } from 'vitest';
import { axisPosition, durationAxis, formatClockTick, timeAxis } from './statChartAxisUtils';

describe('durationAxis', () => {
    it('starts at zero and shows at least an hour when little was logged', () => {
        expect(durationAxis([10, 20])).toEqual({ minimum: 0, maximum: 90, ticks: [0, 30, 60, 90] });
    });

    it('steps in whole hours for long days and keeps the longest one below the top tick', () => {
        const axis = durationAxis([90, 400]);
        expect(axis.ticks).toEqual([0, 120, 240, 360, 480]);
        expect(axis.maximum).toBeGreaterThan(400);
    });

    it('makes room for the target even when every day fell short of it', () => {
        expect(durationAxis([30], 240).maximum).toBeGreaterThanOrEqual(240);
    });
});

describe('timeAxis', () => {
    const custom = {};

    it('zooms in on the hours a week of mornings fall in instead of the whole day', () => {
        const axis = timeAxis(custom, [7 * 60, 7 * 60 + 40, 8 * 60 + 10]);
        expect(axis.minimum).toBe(5 * 60);
        expect(axis.maximum).toBe(10 * 60);
        expect(axis.ticks).toEqual([300, 360, 420, 480, 540, 600]);
    });

    it('widens to keep the target in view', () => {
        const axis = timeAxis(custom, [22 * 60], 18 * 60);
        expect(axis.minimum).toBeLessThanOrEqual(18 * 60);
        expect(axis.maximum).toBeGreaterThanOrEqual(22 * 60);
    });

    it('never runs past midnight on either side', () => {
        const axis = timeAxis(custom, [10, 23 * 60 + 50]);
        expect(axis.minimum).toBe(0);
        expect(axis.maximum).toBe(24 * 60);
    });

    it('shows the whole day while nothing is logged', () => {
        expect(timeAxis(custom, [])).toEqual({ minimum: 0, maximum: 1440, ticks: [0, 360, 720, 1080, 1440] });
    });

    it('keeps the fixed night window of a bedtime stat', () => {
        expect(timeAxis({ systemKey: 'sleep_time' }, [60])).toEqual({ minimum: 0, maximum: 540, ticks: [0, 180, 360, 540] });
    });
});

describe('axisPosition', () => {
    it('places values as a percentage of the axis and clamps the rest', () => {
        const axis = { minimum: 300, maximum: 600, ticks: [] };
        expect(axisPosition(axis, 450)).toBe(50);
        expect(axisPosition(axis, 100)).toBe(0);
        expect(axisPosition(axis, 900)).toBe(100);
    });
});

describe('formatClockTick', () => {
    it('labels whole hours briefly', () => {
        expect(formatClockTick({}, 0)).toBe('12 AM');
        expect(formatClockTick({}, 8 * 60)).toBe('8 AM');
        expect(formatClockTick({}, 18 * 60 + 30)).toBe('6:30 PM');
    });

    it('reads a bedtime scale from its start at 10 PM', () => {
        expect(formatClockTick({ systemKey: 'sleep_time' }, 0)).toBe('10 PM');
        expect(formatClockTick({ systemKey: 'sleep_time' }, 180)).toBe('1 AM');
    });
});
