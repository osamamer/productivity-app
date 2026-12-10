import { describe, expect, it } from 'vitest';
import { dayGridWeeks, durationIntensity, timeShift } from './statDayGridUtils';

describe('the per-day grid for duration and time stats', () => {
    it('lays days out in weeks starting on Sunday, empty days included', () => {
        // 2026-12-01 is a Tuesday.
        const weeks = dayGridWeeks('2026-12-01', '2026-12-07', new Map([['2026-12-02', 90]]));
        expect(weeks).toHaveLength(2);
        expect(weeks[0].slice(0, 2)).toEqual([null, null]);
        expect(weeks[0][2]).toEqual({ date: '2026-12-01', value: undefined });
        expect(weeks[0][3]).toEqual({ date: '2026-12-02', value: 90 });
        expect(weeks[1][1]).toEqual({ date: '2026-12-07', value: undefined });
        expect(weeks[1][2]).toBeNull();
    });

    it('shades a duration day by how it compares to the longest day shown', () => {
        expect(durationIntensity(240, [480, 240, 120])).toBe(0.5);
        expect(durationIntensity(0, [])).toBe(0);
    });

    it('calls a time earlier or later than the usual one, not lower or higher', () => {
        const usual = [7 * 60, 7 * 60 + 10, 7 * 60 + 5];
        expect(timeShift({}, 7 * 60 + 15, usual)).toBe(0);
        expect(timeShift({}, 5 * 60, usual)).toBeLessThan(0);
        expect(timeShift({}, 11 * 60, usual)).toBe(1);
    });

    it('counts a bedtime after midnight as later than one before it', () => {
        const bedtimes = [23 * 60, 23 * 60 + 15, 23 * 60 + 30];
        expect(timeShift({ systemKey: 'sleep_time' }, 60, bedtimes)).toBeGreaterThan(0);
    });
});
