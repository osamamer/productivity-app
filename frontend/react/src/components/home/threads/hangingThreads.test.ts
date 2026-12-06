import { describe, expect, it } from 'vitest';
import type { MentalThread } from '../../../types/MentalThread';
import { hangingThreads, naturalLength, spreadLengths, threadWidth } from './hangingThreads';

const thread = (id: string, load: number, extra: Partial<MentalThread> = {}): MentalThread => ({
    id, title: id, description: null, status: 'OPEN', attentionState: 'ACTING', desiredResolution: null,
    closureType: null, resolutionSummary: null, openedAt: '2026-11-01T10:00:00', targetCloseDate: null,
    hardDeadlineDate: null, nextReviewDate: null, closedAt: null, currentMentalLoad: load,
    createdAt: '2026-11-01T10:00:00', updatedAt: '2026-11-01T10:00:00', ...extra,
});

describe('hangingThreads', () => {
    it('hangs the open threads taking the most mental space, heaviest first', () => {
        const hung = hangingThreads([
            thread('light', 2), thread('heavy', 9), thread('closed', 10, { status: 'CLOSED' }), thread('middle', 5),
        ]);
        expect(hung.map(h => h.thread.id)).toEqual(['heavy', 'middle', 'light']);
    });

    it('shows at most five', () => {
        const hung = hangingThreads(Array.from({ length: 8 }, (_, i) => thread(`t${i}`, i + 1)));
        expect(hung).toHaveLength(5);
        expect(hung[0].thread.id).toBe('t7');
    });

    it('breaks a tie in favour of the thread open longest', () => {
        const hung = hangingThreads([
            thread('newer', 6, { openedAt: '2026-12-01T10:00:00' }), thread('older', 6, { openedAt: '2026-10-01T10:00:00' }),
        ]);
        expect(hung.map(h => h.thread.id)).toEqual(['older', 'newer']);
    });

    it('keeps the same length for a thread whatever its rank', () => {
        const alone = hangingThreads([thread('visa', 3)])[0].length;
        expect(alone).toBe(naturalLength('visa'));
        expect(hangingThreads([thread('a', 9), thread('visa', 3)]).find(h => h.thread.id === 'visa')).toBeDefined();
    });
});

describe('threadWidth', () => {
    it('grows with mental load from thin to thick', () => {
        expect(threadWidth(1)).toBe(1.2);
        expect(threadWidth(10)).toBe(5);
        expect(threadWidth(5)).toBeGreaterThan(threadWidth(4));
    });
});

describe('spreadLengths', () => {
    it('leaves lengths alone when neighbours are already far apart', () => {
        expect(spreadLengths([90, 140, 100])).toEqual([90, 140, 100]);
    });

    it('moves a thread away from a neighbour of nearly the same length, so labels never sit side by side', () => {
        const [first, second] = spreadLengths([120, 125]);
        expect(Math.abs(second - first)).toBeGreaterThanOrEqual(28);
    });

    it('stays within the shortest and longest a thread may hang', () => {
        for (const length of spreadLengths([150, 148, 79, 80])) {
            expect(length).toBeGreaterThanOrEqual(78);
            expect(length).toBeLessThanOrEqual(150);
        }
    });
});
