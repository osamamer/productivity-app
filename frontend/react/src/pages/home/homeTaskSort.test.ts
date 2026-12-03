import { describe, expect, it } from 'vitest';
import { makeTask } from '../../test/fakeBackend';
import { displayedTaskIds, homeTaskSortFor, sortHomeTasks, taskIdsWithDisplayedOrder } from './homeTaskSort';

const at = (taskId: string, time: string | null, overrides = {}) => makeTask({
    taskId, name: taskId, scheduledPerformDateTime: time && `2026-11-26T${time}:00`, ...overrides,
});
const ids = (tasks: { taskId: string }[]) => tasks.map(task => task.taskId);

describe('sortHomeTasks', () => {
    const tasks = [
        at('undated', null, { importance: 10 }),
        at('ten', '10:00', { importance: 9 }),
        at('nine-done', '09:00', { completed: true }),
        at('nine', '09:00', { importance: 1 }),
    ];

    it('orders by priority group, then by time, with completed tasks last', () => {
        const mixedPriorities = [
            ...tasks,
            at('late-high', '18:00', { importance: 10 }),
            at('early-high', '08:00', { importance: 8 }),
            at('medium', '07:00', { importance: 5 }),
        ];
        expect(ids(sortHomeTasks(mixedPriorities, 'priority', tasks))).toEqual([
            'early-high', 'ten', 'late-high', 'undated', 'medium', 'nine', 'nine-done',
        ]);
    });

    it('sorts by time alone, with undated tasks after dated ones and done tasks last', () => {
        expect(ids(sortHomeTasks(tasks, 'time', tasks))).toEqual(['nine', 'ten', 'undated', 'nine-done']);
    });

    it('uses importance only to settle equal times', () => {
        const tied = [at('low', '09:00', { importance: 1 }), at('high', '09:00', { importance: 8 })];
        expect(ids(sortHomeTasks(tied, 'time', tied))).toEqual(['high', 'low']);
    });

    it('follows the saved order in custom, still with done tasks last', () => {
        expect(ids(sortHomeTasks([...tasks].reverse(), 'custom', tasks))).toEqual(['undated', 'ten', 'nine', 'nine-done']);
    });
});

describe('homeTaskSortFor', () => {
    it('keeps custom for the day it was dragged, then returns to the last automatic sort', () => {
        const state = { automatic: 'time', customDayKey: '2026-11-26', customSelected: true } as const;
        expect(homeTaskSortFor(state, '2026-11-26')).toBe('custom');
        expect(homeTaskSortFor(state, '2026-11-27')).toBe('time');
    });
});

describe('order a drag starts from', () => {
    it("keeps a group's tasks together at its earliest task, as Home draws them", () => {
        const tasks = [at('a', '09:00'), at('b', '10:00'), at('c', '11:00')];
        const group = { groupId: 'g', name: 'G', taskIds: ['a', 'c'], displayOrder: 0 };
        expect(displayedTaskIds(tasks, [group])).toEqual(['a', 'c', 'b']);
    });

    it("swaps today's tasks among their saved slots, leaving other days and unknown ids out of it", () => {
        const all = [at('a', null), at('other-day', null), at('b', null)];
        expect(taskIdsWithDisplayedOrder(all, ['b', 'not-loaded', 'a'])).toEqual(['b', 'other-day', 'a']);
    });
});
