import { describe, expect, it } from 'vitest';
import {
    editableStatScheduleDays, isStatScheduleDayAvailable, isStatSchedulePastWeek,
    mergeStatScheduleDays, visibleStatScheduleDays,
} from './statRecurringTaskUtils';

describe('statRecurringTaskUtils', () => {
    // Thursday, Dec 10, 2026 at 14:00 (week starts Sunday Dec 6, 2026)
    const thursday = new Date(2026, 11, 10, 14, 0, 0);

    it('detects past weeks relative to the current Sunday week start', () => {
        expect(isStatSchedulePastWeek('2026-11-29', thursday)).toBe(true);
        expect(isStatSchedulePastWeek('2026-12-06', thursday)).toBe(false);
        expect(isStatSchedulePastWeek('2026-12-13', thursday)).toBe(false);
    });

    it('marks earlier days this week and any day in a past week unavailable', () => {
        expect(isStatScheduleDayAvailable('MONDAY', '18:00', '2026-12-06', thursday)).toBe(false);
        expect(isStatScheduleDayAvailable('THURSDAY', '13:00', '2026-12-06', thursday)).toBe(false);
        expect(isStatScheduleDayAvailable('THURSDAY', '15:00', '2026-12-06', thursday)).toBe(true);
        expect(isStatScheduleDayAvailable('FRIDAY', '09:00', '2026-12-06', thursday)).toBe(true);
        expect(isStatScheduleDayAvailable('FRIDAY', '09:00', '2026-11-29', thursday)).toBe(false);
    });

    it('shows both past planned days and editable days in selected-weeks mode', () => {
        expect(visibleStatScheduleDays(['FRIDAY'], ['MONDAY', 'WEDNESDAY'], false))
            .toEqual(['MONDAY', 'WEDNESDAY', 'FRIDAY']);
        expect(visibleStatScheduleDays(['FRIDAY'], ['MONDAY', 'WEDNESDAY'], true))
            .toEqual(['FRIDAY']);
    });

    it('keeps only editable future days when updating selected-weeks days', () => {
        expect(editableStatScheduleDays(
            ['MONDAY', 'WEDNESDAY', 'FRIDAY', 'SATURDAY'],
            '09:00',
            '2026-12-06',
            false,
            thursday,
        )).toEqual(['FRIDAY', 'SATURDAY']);
    });

    it('merges past and upcoming days in calendar order without duplicates', () => {
        expect(mergeStatScheduleDays(['FRIDAY', 'MONDAY'], ['WEDNESDAY', 'MONDAY']))
            .toEqual(['MONDAY', 'WEDNESDAY', 'FRIDAY']);
    });
});
