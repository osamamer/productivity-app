import { describe, expect, it } from 'vitest';
import type { StatDefinition } from '../../types/Stats';
import { canEarnGold, isGoldStatAnswer } from './goldStatCircle';

function stat(overrides: Partial<StatDefinition>): StatDefinition {
    return { id: 'stat', name: 'Stat', type: 'BOOLEAN', morality: 'GOOD', displayOrder: 0, userId: 'user', ...overrides };
}

describe('isGoldStatAnswer', () => {
    it('turns gold for yes on a good habit', () => {
        expect(isGoldStatAnswer(stat({ morality: 'GOOD' }), 1)).toBe(true);
        expect(isGoldStatAnswer(stat({ morality: 'NICE_TO_HAVE' }), 1)).toBe(true);
    });

    it('stays plain on a day a linked task was scheduled, since that yes was planned', () => {
        expect(isGoldStatAnswer(stat({ morality: 'GOOD' }), 1, 'RECORDED', true)).toBe(false);
    });

    it('is possible only for yes/no stats where yes is the good answer', () => {
        expect(canEarnGold(stat({ morality: 'GOOD' }))).toBe(true);
        expect(canEarnGold(stat({ morality: 'BAD' }))).toBe(false);
        expect(canEarnGold(stat({ type: 'NUMBER' }))).toBe(false);
    });

    it('leaves a no on a bad habit green, since nothing planned was carried out', () => {
        expect(isGoldStatAnswer(stat({ morality: 'BAD' }), 0)).toBe(false);
        expect(isGoldStatAnswer(stat({ morality: 'NICE_TO_AVOID' }), 0)).toBe(false);
    });

    it('stays plain for the other answer, neutral stats, missing or not planned days', () => {
        expect(isGoldStatAnswer(stat({ morality: 'GOOD' }), 0)).toBe(false);
        expect(isGoldStatAnswer(stat({ morality: 'BAD' }), 1)).toBe(false);
        expect(isGoldStatAnswer(stat({ morality: 'NEUTRAL' }), 1)).toBe(false);
        expect(isGoldStatAnswer(stat({ morality: 'GOOD' }), undefined)).toBe(false);
        expect(isGoldStatAnswer(stat({ morality: 'GOOD' }), 1, 'NOT_PLANNED')).toBe(false);
    });

    it('applies only to yes/no stats', () => {
        expect(isGoldStatAnswer(stat({ type: 'NUMBER', goodThreshold: 1 }), 5)).toBe(false);
    });
});
