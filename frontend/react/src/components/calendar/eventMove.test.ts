import { describe, expect, it } from 'vitest';
import { makeEvent } from '../../test/fakeBackend';
import { planEventMove, shiftWeekdays } from './eventMove';

const at = (value: string) => new Date(value);

describe('planEventMove', () => {
    const oneOff = makeEvent({ title: 'Dentist', startTime: '2026-12-08T09:00:00.000Z', endTime: '2026-12-08T10:00:00.000Z' });

    it('rewrites a one-off event at its new time and length, whatever the scope', () => {
        const plan = planEventMove(oneOff,
            { start: at('2026-12-08T09:00:00Z'), end: at('2026-12-08T10:00:00Z') },
            { start: at('2026-12-10T14:00:00Z'), end: at('2026-12-10T15:30:00Z') },
            'occurrence');

        expect(plan).toEqual({
            kind: 'event',
            input: expect.objectContaining({
                title: 'Dentist',
                startTime: '2026-12-10T14:00:00.000Z',
                endTime: '2026-12-10T15:30:00.000Z',
                recurrenceFrequency: 'NONE',
            }),
        });
    });

    const weekly = makeEvent({
        title: 'Swim',
        startTime: '2026-11-02T18:00:00.000Z',
        endTime: '2026-11-02T19:00:00.000Z',
        recurrenceFrequency: 'CUSTOM',
        recurrenceInterval: 1,
        recurrenceUnit: 'WEEKS',
        recurrenceDaysOfWeek: ['MONDAY', 'WEDNESDAY'],
    });
    const wednesday = { start: at('2026-12-09T18:00:00Z'), end: at('2026-12-09T19:00:00Z') };

    it('moves only the dragged date of a repeating event for "this occurrence"', () => {
        const plan = planEventMove(weekly, wednesday,
            { start: at('2026-12-10T07:00:00Z'), end: at('2026-12-10T08:00:00Z') }, 'occurrence');

        expect(plan).toEqual({
            kind: 'occurrence',
            move: { startDate: null, endDate: null, startTime: '2026-12-10T07:00:00.000Z', endTime: '2026-12-10T08:00:00.000Z' },
        });
    });

    it('moves the whole series by the same days, to the new time and length, for "all occurrences"', () => {
        const plan = planEventMove(weekly, wednesday,
            { start: at('2026-12-10T07:00:00Z'), end: at('2026-12-10T07:30:00Z') }, 'all');

        expect(plan).toEqual({
            kind: 'event',
            input: expect.objectContaining({
                startTime: '2026-11-03T07:00:00.000Z',
                endTime: '2026-11-03T07:30:00.000Z',
                recurrenceDaysOfWeek: ['TUESDAY', 'THURSDAY'],
            }),
        });
    });

    it('keeps the series start date when a repeating event only changes time', () => {
        const plan = planEventMove(weekly, wednesday,
            { start: at('2026-12-09T20:00:00Z'), end: at('2026-12-09T21:00:00Z') }, 'all');

        expect(plan?.kind === 'event' && plan.input.startTime).toBe('2026-11-02T20:00:00.000Z');
        expect(plan?.kind === 'event' && plan.input.recurrenceDaysOfWeek).toEqual(['MONDAY', 'WEDNESDAY']);
    });

    it('moves an all-day series by whole days', () => {
        const daily = makeEvent({ title: 'Holiday', allDay: true, startDate: '2026-12-01', endDate: '2026-12-01', recurrenceFrequency: 'DAILY' });
        const plan = planEventMove(daily,
            { start: at('2026-12-08T00:00:00Z'), end: at('2026-12-09T00:00:00Z') },
            { start: at('2026-12-10T00:00:00Z'), end: at('2026-12-11T00:00:00Z') }, 'all');

        expect(plan?.kind === 'event' && plan.input).toEqual(expect.objectContaining({ startDate: '2026-12-03', endDate: '2026-12-03' }));
    });
});

describe('shiftWeekdays', () => {
    it('wraps past Saturday back to Sunday and keeps the week order', () => {
        expect(shiftWeekdays(['FRIDAY', 'SATURDAY'], 1)).toEqual(['SUNDAY', 'SATURDAY']);
        expect(shiftWeekdays(['MONDAY'], -2)).toEqual(['SATURDAY']);
        expect(shiftWeekdays(null, 3)).toBeNull();
    });
});
