import { describe, expect, it } from 'vitest';
import { nextSubtaskDisplayOrder, sortSubtasks } from '../../../shared/subtaskOrdering';

const sub = (taskId: string, displayOrder: number, creationDateTime = '2026-11-26T09:00:00') => ({
    taskId, displayOrder, creationDateTime,
});

describe('subtask ordering', () => {
    it('orders by display order before creation time', () => {
        const sorted = sortSubtasks([
            sub('late-first', 0, '2026-11-26T12:00:00'),
            sub('early-second', 1, '2026-11-26T08:00:00'),
        ]);
        expect(sorted.map(item => item.taskId)).toEqual(['late-first', 'early-second']);
    });

    it('breaks display order ties by creation time, then id', () => {
        const sorted = sortSubtasks([
            sub('b', 0, '2026-11-26T09:00:00'),
            sub('a', 0, '2026-11-26T09:00:00'),
            sub('c', 0, '2026-11-26T08:00:00'),
        ]);
        expect(sorted.map(item => item.taskId)).toEqual(['c', 'a', 'b']);
    });

    it('does not change the input array', () => {
        const items = [sub('b', 1), sub('a', 0)];
        sortSubtasks(items);
        expect(items.map(item => item.taskId)).toEqual(['b', 'a']);
    });

    it('gives a new subtask the display order the backend will: one past the last, 0 when first', () => {
        expect(nextSubtaskDisplayOrder([])).toBe(0);
        expect(nextSubtaskDisplayOrder([sub('a', 0), sub('b', 4)])).toBe(5);
    });
});
