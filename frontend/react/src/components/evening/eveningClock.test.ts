import { describe, expect, it } from 'vitest';
import { eveningDateKey, eveningInstant, eveningPhase, timeToYourself } from './eveningClock';

const preference = { enabled: true, startsAt: '20:30:00', bedtime: '00:00:00', timeZone: 'UTC' };
const at = (time: string) => new Date(`2026-11-26T${time}:00`);

describe('evening clock', () => {
    it('moves from the day through the question and the evening to the soft landing', () => {
        expect(eveningPhase(preference, at('19:59'))).toBe('day');
        expect(eveningPhase(preference, at('20:00'))).toBe('check');
        expect(eveningPhase(preference, at('20:30'))).toBe('evening');
        expect(eveningPhase(preference, at('23:15'))).toBe('landing');
    });

    it('lasts until five in the morning and belongs to the day it started on', () => {
        expect(eveningPhase(preference, at('04:59'))).toBe('landing');
        expect(eveningPhase(preference, at('05:00'))).toBe('day');
        expect(eveningDateKey(at('04:59'))).toBe('2026-11-25');
        expect(eveningDateKey(at('05:00'))).toBe('2026-11-26');
    });

    it('stays out of the way while turned off', () => {
        expect(eveningPhase({ ...preference, enabled: false }, at('22:00'))).toBe('day');
    });

    it('counts the time to yourself across midnight', () => {
        expect(timeToYourself(preference, at('23:15'))).toBe('2 h 45 min');
        expect(timeToYourself(preference, at('00:30'))).toBe('4 h');
    });

    it('puts a bedtime after midnight on the next date', () => {
        expect(eveningInstant('2026-11-26', '00:30')).toEqual(new Date('2026-11-27T00:30:00'));
        expect(eveningInstant('2026-11-26', '23:30')).toEqual(new Date('2026-11-26T23:30:00'));
    });
});
