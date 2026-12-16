import { describe, expect, it } from 'vitest';
import { makeTask } from '../../../test/fakeBackend';
import type { StatDefinition } from '../../../types/Stats';
import {
    allDayEvents, busyBlocks, changedItemsByStat, countChanges, editablePlan, fillFreeTime, fixedPlan,
    isMovableEvent, layoutLanes, overlapping, plannableStats, sketchedSpan, statColor,
} from './weekPlan';

const weekStart = new Date('2026-12-06T00:00:00');
const now = new Date('2026-12-08T12:00:00');

function stat(overrides: Partial<StatDefinition> & Pick<StatDefinition, 'id' | 'name'>): StatDefinition {
    return { type: 'BOOLEAN', displayOrder: 0, ...overrides } as StatDefinition;
}

const gym = stat({ id: 'gym', name: 'Gym', recurringTaskSeriesId: 'gym-series' });

describe('week plan', () => {
    it('plans only your own yes/no stats that are not archived, secret or sub-stats', () => {
        const stats = [
            gym,
            stat({ id: 'sleep', name: 'Sleep', type: 'DURATION' }),
            stat({ id: 'old', name: 'Old', archived: true }),
            stat({ id: 'hidden', name: 'Hidden', secret: true }),
            stat({ id: 'focus', name: 'Focus', systemKey: 'FOCUS' }),
            stat({ id: 'part', name: 'Part', parentDefinitionId: 'gym' }),
        ];
        expect(plannableStats(stats).map(item => item.id)).toEqual(['gym']);
    });

    it('lets the week\'s upcoming planned tasks be changed with their duration, and labels fixed reasons', () => {
        const tasks = [
            makeTask({ taskId: 't1', name: 'Gym', linkedStatDefinitionId: 'gym', statScheduleWeekStart: '2026-12-06', scheduledPerformDateTime: '2026-12-10T18:00:00', plannedDurationMinutes: 90 }),
            makeTask({ taskId: 't2', name: 'Gym', linkedStatDefinitionId: 'gym', statScheduleWeekStart: '2026-12-06', scheduledPerformDateTime: '2026-12-07T18:00:00' }),
            makeTask({ taskId: 't3', name: 'Gym', linkedStatDefinitionId: 'gym', statScheduleWeekStart: '2026-12-06', scheduledPerformDateTime: '2026-12-11T18:00:00', completed: true }),
            makeTask({ taskId: 't4', name: 'Gym', taskSeriesId: 'gym-series', scheduledPerformDateTime: '2026-12-12T09:00:00' }),
            makeTask({ taskId: 't5', name: 'Gym', linkedStatDefinitionId: 'gym', statScheduleWeekStart: '2026-12-13', scheduledPerformDateTime: '2026-12-14T18:00:00' }),
        ];

        expect(editablePlan(tasks, [gym], weekStart, now)).toEqual([
            { id: 't1', statId: 'gym', at: '2026-12-10T18:00', duration: 90 },
        ]);
        expect(fixedPlan(tasks, [gym], weekStart, now).map(item => [item.at, item.reason]).sort()).toEqual([
            ['2026-12-07T18:00', 'past'],
            ['2026-12-11T18:00', 'done'],
            ['2026-12-12T09:00', 'repeat'],
        ]);
    });

    it('counts a move or resize as one change and sends only the stats that changed', () => {
        const original = [
            { id: 'a', statId: 'gym', at: '2026-12-10T18:00', duration: 60 },
            { id: 'b', statId: 'read', at: '2026-12-09T21:00', duration: 60 },
        ];
        const moved = [
            { id: 'a', statId: 'gym', at: '2026-12-11T07:00', duration: 60 },
            { id: 'b', statId: 'read', at: '2026-12-09T21:00', duration: 60 },
        ];
        const resized = [
            { id: 'a', statId: 'gym', at: '2026-12-10T18:00', duration: 90 },
            { id: 'b', statId: 'read', at: '2026-12-09T21:00', duration: 60 },
        ];

        expect(countChanges(original, moved)).toBe(1);
        expect(countChanges(original, resized)).toBe(1);
        expect(changedItemsByStat(original, moved)).toEqual({ gym: [{ at: '2026-12-11T07:00', durationMinutes: 60 }] });
        expect(changedItemsByStat(original, resized)).toEqual({ gym: [{ at: '2026-12-10T18:00', durationMinutes: 90 }] });
        expect(changedItemsByStat(original, [moved[1]])).toEqual({ gym: [] });
    });

    it('fills each remaining day once with the chosen duration, in a free evening slot', () => {
        const busy = busyBlocks([
            { id: 'dinner', title: 'Dinner', start: '2026-12-09T17:00:00', end: '2026-12-09T18:30:00' },
        ], weekStart, new Set());
        const draft = [{ id: 'a', statId: 'gym', at: '2026-12-10T19:00', duration: 60 }];
        let seq = 0;

        const filled = fillFreeTime('gym', 90, draft, [], busy, weekStart, now, () => `n-${++seq}`);

        expect(filled.map(item => [item.at, item.duration])).toEqual([
            ['2026-12-10T19:00', 60],
            ['2026-12-08T17:00', 90],
            ['2026-12-09T18:30', 90],
            ['2026-12-11T17:00', 90],
            ['2026-12-12T17:00', 90],
        ]);
    });

    it('extracts timed busy blocks and all-day calendar events separately', () => {
        const items = [
            { id: 'standup', title: 'Standup', start: '2026-12-07T09:00:00', end: '2026-12-07T09:15:00' },
            { id: 'task', title: 'Call mum', start: '2026-12-07T12:00:00' },
            { id: 'holiday', title: 'Holiday', start: '2026-12-08', end: '2026-12-10', allDay: true, extendedProps: { eventType: 'calendarEvent' } },
            { id: 'window-task', title: 'Someday', start: '2026-12-08', allDay: true, extendedProps: { eventType: 'task' } },
            { id: 'gym-task', title: 'Gym', start: '2026-12-08T18:00:00' },
            { id: 'later', title: 'Next week', start: '2026-12-14T09:00:00' },
        ];
        const blocks = busyBlocks(items, weekStart, new Set(['gym-task']));

        expect(blocks.map(block => [block.title, block.end.getHours() * 60 + block.end.getMinutes()])).toEqual([
            ['Standup', 9 * 60 + 15],
            ['Call mum', 12 * 60 + 30],
        ]);
        expect(allDayEvents(items, weekStart)).toEqual([
            { id: 'holiday', title: 'Holiday', days: [2, 3] },
        ]);
    });

    it('detects overlapping blocks and gives each stat a stable colour by id', () => {
        const at = (hour: number, minutes = 0) => new Date(2026, 11, 7, hour, minutes);
        const clashes = overlapping(at(9, 15), at(10, 15), [
            { id: 'a', title: 'Dentist', start: at(9, 0), end: at(9, 30) },
            { id: 'b', title: 'Lunch', start: at(12, 0), end: at(13, 0) },
        ]);
        expect(clashes).toEqual(['Dentist']);
        expect(statColor('gym')).toBe(statColor('gym'));
    });

    it('puts overlapping blocks side by side and lets the rest take the full width', () => {
        const at = (hour: number, minutes = 0) => new Date(2026, 11, 7, hour, minutes);
        const placed = layoutLanes([
            { id: 'a', title: 'A', start: at(9), end: at(10) },
            { id: 'b', title: 'B', start: at(9, 30), end: at(10, 30) },
            { id: 'c', title: 'C', start: at(12), end: at(13) },
        ]);

        expect(placed.map(item => [item.block.id, item.lane, item.lanes])).toEqual([
            ['a', 0, 2], ['b', 1, 2], ['c', 0, 1],
        ]);
    });
});

describe('isMovableEvent', () => {
    const event = { id: 'e1:2026-12-08', start: '2026-12-08T09:00:00', extendedProps: { eventType: 'calendarEvent', calendarEventId: 'e1', calendarEventOccurrenceKey: '2026-12-08' } };

    it('lets own timed events, chunks and planned focus be dragged', () => {
        expect(isMovableEvent(event)).toBe(true);
        expect(isMovableEvent({ ...event, extendedProps: { ...event.extendedProps, plannedKind: 'focus' } })).toBe(true);
    });

    it('leaves imported events, all-day events and tasks in place', () => {
        expect(isMovableEvent({ ...event, editable: false })).toBe(false);
        expect(isMovableEvent({ ...event, allDay: true })).toBe(false);
        expect(isMovableEvent({ id: 't1', start: '2026-12-08T09:00:00', extendedProps: { eventType: 'task' } })).toBe(false);
        expect(isMovableEvent(undefined)).toBe(false);
    });
});

describe('sketchedSpan', () => {
    it('gives a click an hour, kept inside the grid', () => {
        expect(sketchedSpan(120, 120, false, 1080)).toEqual({ minutes: 120, duration: 60 });
        expect(sketchedSpan(1065, 1065, false, 1080)).toEqual({ minutes: 1020, duration: 60 });
    });

    it('covers every slot dragged over, upwards or downwards', () => {
        expect(sketchedSpan(120, 165, true, 1080)).toEqual({ minutes: 120, duration: 60 });
        expect(sketchedSpan(165, 120, true, 1080)).toEqual({ minutes: 120, duration: 60 });
        expect(sketchedSpan(1050, 1065, true, 1080)).toEqual({ minutes: 1050, duration: 30 });
    });
});
