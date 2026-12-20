import { describe, expect, it } from 'vitest';
import { makeTask } from '../../test/fakeBackend';
import { taskWindow, windowCoversDay, windowDays, windowDaysLeft, windowLength, windowWaitsOn } from '../../../../shared/taskWindow.ts';
import { splitTasksByDate } from './taskDateBuckets';
import { windowBadgeText } from '../../components/task-row/taskWindowText';

const passport = makeTask({ taskId: 'passport', name: 'Renew passport', scheduledPerformDateTime: '2026-12-07T10:00:00', scheduledEndDate: '2026-12-10' });

describe('task date windows', () => {
    it('a task ending on its own day has no window', () => {
        expect(taskWindow(makeTask({ name: 'Call', scheduledPerformDateTime: '2026-12-07T10:00:00', scheduledEndDate: '2026-12-07' }))).toBeNull();
        expect(windowLength(passport)).toBe(4);
    });

    it('an open ranged task belongs to every day of its window and no other', () => {
        expect(['2026-12-06', '2026-12-07', '2026-12-09', '2026-12-10', '2026-12-11'].map(day => windowCoversDay(passport, day)))
            .toEqual([false, true, true, true, false]);
    });

    it('the calendar shows it on each day of its window that is in view, and once done only on that day', () => {
        expect(windowDays(passport, '2026-12-09', '2026-12-31')).toEqual(['2026-12-09', '2026-12-10']);
        const done = { ...passport, completed: true, completionDateTime: '2026-12-08T15:00:00' };
        expect(windowDays(done, '2026-12-01', '2026-12-31')).toEqual(['2026-12-08']);
    });

    it('a done ranged task stays only on the day it was done, clamped into the window', () => {
        const doneWednesday = { ...passport, completed: true, completionDateTime: '2026-12-09T15:00:00' };
        const doneEarly = { ...passport, completed: true, completionDateTime: '2026-12-01T15:00:00' };

        expect(windowCoversDay(doneWednesday, '2026-12-08')).toBe(false);
        expect(windowCoversDay(doneWednesday, '2026-12-09')).toBe(true);
        expect(windowCoversDay(doneEarly, '2026-12-07')).toBe(true);
    });

    it('Home lists a ranged task as today until its last day, and as late only after it', () => {
        expect(splitTasksByDate([passport], '2026-12-06').future).toHaveLength(1);
        expect(splitTasksByDate([passport], '2026-12-09').today).toHaveLength(1);
        expect(splitTasksByDate([passport], '2026-12-11').past).toHaveLength(1);
    });

    it('its row counts down to the last day', () => {
        expect(windowDaysLeft(passport, '2026-12-08')).toBe(3);
        expect(windowBadgeText(passport, '2026-12-08')).toBe('until Thu');
        expect(windowBadgeText(passport, '2026-12-10')).toBe('last day');
        expect(windowBadgeText(makeTask({ name: 'Call', scheduledPerformDateTime: '2026-12-07T10:00:00' }), '2026-12-07')).toBeNull();
    });
});

describe('a ranged task and finishing the day', () => {
    it('can wait on every day of its window but the last', () => {
        expect(windowWaitsOn(passport, '2026-12-07')).toBe(true);
        expect(windowWaitsOn(passport, '2026-12-09')).toBe(true);
        expect(windowWaitsOn(passport, '2026-12-10')).toBe(false);
    });

    it('no longer waits once done, and a one-day task never does', () => {
        expect(windowWaitsOn({ ...passport, completed: true }, '2026-12-08')).toBe(false);
        expect(windowWaitsOn(makeTask({ name: 'Call', scheduledPerformDateTime: '2026-12-07T10:00:00' }), '2026-12-07')).toBe(false);
    });
});
