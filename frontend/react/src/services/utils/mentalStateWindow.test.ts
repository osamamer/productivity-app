import { describe, expect, it } from 'vitest';
import { isCurrentMentalState } from '../../../../shared/mentalStateWindow.ts';

describe('the current mental state', () => {
    const now = Date.parse('2026-12-06T12:00:00Z');

    it('is a check-in from the last two hours', () => {
        expect(isCurrentMentalState('2026-12-06T10:30:00Z', now)).toBe(true);
        expect(isCurrentMentalState('2026-12-06T10:00:00Z', now)).toBe(true);
    });

    it('is not an older check-in, a missing one or one from the future', () => {
        expect(isCurrentMentalState('2026-12-06T09:59:00Z', now)).toBe(false);
        expect(isCurrentMentalState(null, now)).toBe(false);
        expect(isCurrentMentalState('2026-12-06T12:05:00Z', now)).toBe(false);
    });

    it('allows for a device clock slightly behind the server', () => {
        expect(isCurrentMentalState('2026-12-06T12:01:00Z', now)).toBe(true);
    });
});
