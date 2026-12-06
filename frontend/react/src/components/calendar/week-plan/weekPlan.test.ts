import { describe, expect, it } from 'vitest';
import { makeTask } from '../../../test/fakeBackend';
import type { StatDefinition } from '../../../types/Stats';
import {
    busyBlocks, changedTimesByStat, countChanges, editablePlan, fillFreeTime, fixedPlan, layoutLanes, plannableStats,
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

    it('lets the week\'s upcoming planned tasks be changed, and keeps done, past and repeating ones fixed', () => {
        const tasks = [
            makeTask({ name: 'Gym', linkedStatDefinitionId: 'gym', statScheduleWeekStart: '2026-12-06', scheduledPerformDateTime: '2026-12-10T18:00:00' }),
            makeTask({ name: 'Gym', linkedStatDefinitionId: 'gym', statScheduleWeekStart: '2026-12-06', scheduledPerformDateTime: '2026-12-07T18:00:00' }),
            makeTask({ name: 'Gym', linkedStatDefinitionId: 'gym', statScheduleWeekStart: '2026-12-06', scheduledPerformDateTime: '2026-12-11T18:00:00', completed: true }),
            makeTask({ name: 'Gym', taskSeriesId: 'gym-series', scheduledPerformDateTime: '2026-12-12T09:00:00' }),
            makeTask({ name: 'Gym', linkedStatDefinitionId: 'gym', statScheduleWeekStart: '2026-12-13', scheduledPerformDateTime: '2026-12-14T18:00:00' }),
        ];

        expect(editablePlan(tasks, [gym], weekStart, now)).toEqual([{ statId: 'gym', at: '2026-12-10T18:00' }]);
        expect(fixedPlan(tasks, [gym], weekStart, now).map(item => item.at).sort()).toEqual([
            '2026-12-07T18:00', '2026-12-11T18:00', '2026-12-12T09:00',
        ]);
    });

    it('counts each placed or removed stat as a change and sends only the stats that changed', () => {
        const original = [{ statId: 'gym', at: '2026-12-10T18:00' }, { statId: 'read', at: '2026-12-09T21:00' }];
        const draft = [{ statId: 'gym', at: '2026-12-11T07:00' }, { statId: 'read', at: '2026-12-09T21:00' }];

        expect(countChanges(original, draft)).toBe(2);
        expect(changedTimesByStat(original, draft)).toEqual({ gym: ['2026-12-11T07:00'] });
        expect(changedTimesByStat(original, [draft[1]])).toEqual({ gym: [] });
    });

    it('fills each remaining day once, in a free evening hour, skipping days already past', () => {
        const busy = busyBlocks([
            { id: 'dinner', title: 'Dinner', start: '2026-12-09T17:00:00', end: '2026-12-09T18:30:00' },
        ], weekStart, new Set());
        const draft = [{ statId: 'gym', at: '2026-12-10T19:00' }];

        const filled = fillFreeTime('gym', draft, [], busy, weekStart, now);

        expect(filled.map(item => item.at)).toEqual([
            '2026-12-10T19:00',
            '2026-12-08T17:00',
            '2026-12-09T18:30',
            '2026-12-11T17:00',
            '2026-12-12T17:00',
        ]);
    });

    it('treats the week\'s timed events and tasks as busy, but not all-day ones or the stat tasks themselves', () => {
        const blocks = busyBlocks([
            { id: 'standup', title: 'Standup', start: '2026-12-07T09:00:00', end: '2026-12-07T09:15:00' },
            { id: 'task', title: 'Call mum', start: '2026-12-07T12:00:00' },
            { id: 'holiday', title: 'Holiday', start: '2026-12-08', allDay: true },
            { id: 'gym-task', title: 'Gym', start: '2026-12-08T18:00:00' },
            { id: 'later', title: 'Next week', start: '2026-12-14T09:00:00' },
        ], weekStart, new Set(['gym-task']));

        expect(blocks.map(block => [block.title, block.end.getHours() * 60 + block.end.getMinutes()])).toEqual([
            ['Standup', 9 * 60 + 15],
            ['Call mum', 12 * 60 + 30],
        ]);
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
