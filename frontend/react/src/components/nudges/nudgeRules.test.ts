import { describe, expect, it } from 'vitest';
import { makeTask } from '../../test/fakeBackend';
import type { Nudge, NudgeState } from '../../types/Nudge';
import type { PathRoad, PathsOverview } from '../../types/Path';
import { dueNudge, type NudgeFacts } from './nudgeRules';

const DATE = '2026-12-02'; // a Wednesday
const at = (time: string) => new Date(`${DATE}T${time}:00`);
const minutesBefore = (now: Date, minutes: number) => now.getTime() - minutes * 60_000;

function facts(time: string, state: Partial<NudgeState> = {}, rest: Partial<NudgeFacts> = {}): NudgeFacts {
    return {
        now: at(time), todayTasks: [], paths: null, driftSegments: [], ...rest,
        state: {
            date: DATE, morning: null, recent: [], postponedTasks: [], ...state,
            preference: { enabled: true, dailyLimit: 3, forMe: true, drift: true, path: true, postponed: true, ...state.preference },
        },
    };
}
const shown = (kind: Nudge['kind'], time: string, subject = 'x', date = DATE): Nudge => (
    { date, kind, subject, response: null, createdAt: new Date(`${date}T${time}:00`).toISOString() }
);
const pathAt = (elapsedDays: number, achieved: number, target = 3) => ({
    paths: [{
        path: { id: 'body', name: 'Body', paused: false, signal: { inputs: [{ statName: 'Gym', scoring: 'TIMES', direction: 'MORE_IS_BETTER', target }] } },
        weeks: [{ weekStart: '2026-11-29', elapsedDays, strength: 0, inputs: [{ score: 0, achieved }] }],
    } as unknown as PathRoad],
} as PathsOverview);

describe('dueNudge', () => {
    const postponedTasks = [{ taskId: 'tax', name: 'Tax papers', times: 4 }];

    it('stays quiet at night, past the daily limit and within an hour of the last one', () => {
        expect(dueNudge(facts('10:00', { postponedTasks }))).toEqual({ kind: 'POSTPONED', subject: 'tax' });
        expect(dueNudge(facts('08:00', { postponedTasks }))).toBeNull();
        expect(dueNudge(facts('10:00', { postponedTasks, recent: [shown('PATH', '09:30')] }))).toBeNull();
        const recent = [shown('PATH', '09:00'), shown('DRIFT', '10:00'), shown('FOR_ME', '11:00')];
        expect(dueNudge(facts('15:00', { postponedTasks, recent }))).toBeNull();
    });

    it('asks about a postponed task at most once in two weeks', () => {
        expect(dueNudge(facts('10:00', { postponedTasks, recent: [shown('POSTPONED', '10:00', 'tax', '2026-11-25')] }))).toBeNull();
    });

    it('speaks up for your own thing from the afternoon while it is open', () => {
        const todayTasks = [makeTask({ taskId: 'write', name: 'Write' })];
        const morning = { taskId: 'write' };
        expect(dueNudge(facts('14:00', { morning }, { todayTasks }))).toBeNull();
        expect(dueNudge(facts('15:00', { morning }, { todayTasks }))).toEqual({ kind: 'FOR_ME', subject: 'write' });
        expect(dueNudge(facts('15:00', { morning }, { todayTasks: [{ ...todayTasks[0], completed: true }] }))).toBeNull();
    });

    it('notices drifting only when a timed task is late and a chosen app is still taking the time', () => {
        const now = at('16:10');
        const late = [makeTask({ taskId: 'report', name: 'Report', scheduledPerformDateTime: `${DATE}T15:45:00` })];
        const segment = (from: number, to: number) => [{ start: minutesBefore(now, from), end: minutesBefore(now, to), appId: 'video', title: null }];
        expect(dueNudge(facts('16:10', {}, { todayTasks: late, driftSegments: segment(35, 0) }))).toEqual({ kind: 'DRIFT', subject: 'report' });
        expect(dueNudge(facts('16:10', {}, { todayTasks: late, driftSegments: segment(20, 0) }))).toBeNull();
        expect(dueNudge(facts('16:10', {}, { todayTasks: late, driftSegments: segment(40, 8) }))).toBeNull();
        const untimed = [makeTask({ name: 'Report', scheduledPerformDateTime: `${DATE}T00:00:00` })];
        expect(dueNudge(facts('16:10', {}, { todayTasks: untimed, driftSegments: segment(35, 0) }))).toBeNull();
    });

    it('mentions a path behind midweek, while it can be saved, once a week', () => {
        expect(dueNudge(facts('10:00', {}, { paths: pathAt(4, 1) }))).toEqual({ kind: 'PATH', subject: 'body' });
        expect(dueNudge(facts('10:00', {}, { paths: pathAt(3, 0) }))).toBeNull();
        expect(dueNudge(facts('10:00', {}, { paths: pathAt(4, 2) }))).toBeNull();
        expect(dueNudge(facts('10:00', {}, { paths: pathAt(6, 0) }))).toBeNull();
        expect(dueNudge(facts('10:00', { recent: [shown('PATH', '10:00', 'body', '2026-12-01')] }, { paths: pathAt(4, 1) }))).toBeNull();
    });

    it('respects a kind that is off', () => {
        const preference = { enabled: true, dailyLimit: 3, forMe: true, drift: true, path: true, postponed: false };
        expect(dueNudge(facts('10:00', { postponedTasks, preference }))).toBeNull();
    });
});
