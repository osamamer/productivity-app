import { describe, expect, it } from 'vitest';
import type { Checkpoint, Milestone } from '../../types/Path';
import { paceText, planText, ribbonLayout } from './ribbonLayout';

const TODAY = '2026-11-28';

function checkpoint(overrides: Partial<Checkpoint> = {}): Checkpoint {
    return {
        id: 'c', projectId: 'p', name: 'Act II', targetDate: '2027-01-27', displayOrder: 0,
        metric: { statDefinitionId: 'words', statName: 'Words', unit: 'words', valueSource: 'VALUE', valueType: 'NUMBER',
            aggregation: 'SUM', countFrom: '2026-10-29', baseline: 0, targetValue: 10, falling: false },
        current: 5, progress: 0.5, reachedOn: null, projectedOn: null, taskCount: 0, completedTaskCount: 0, ...overrides,
    };
}

function milestone(overrides: Partial<Milestone> = {}): Milestone {
    return {
        id: 'm', projectId: 'p', name: 'Rewrite', targetDate: '2027-03-28', displayOrder: 0, done: false, doneOn: null,
        progress: 0.5, projectedOn: null, taskCount: 0, completedTaskCount: 0, checkpoints: [checkpoint()], ...overrides,
    };
}

describe('the project ribbon', () => {
    it('runs from when counting started to the target, with today and checkpoints placed between', () => {
        // 2026-10-29 to 2027-03-28 is 150 days; today is day 30, the checkpoint day 90.
        const ribbon = ribbonLayout(milestone(), TODAY);
        expect(ribbon.start).toBe('2026-10-29');
        expect(ribbon.end).toBe('2027-03-28');
        expect(ribbon.todayX).toBeCloseTo(0.2);
        expect(ribbon.checkpoints[0].x).toBeCloseTo(0.6);
        expect(ribbon.targetX).toBe(1);
        expect(ribbon.plannedShare).toBeCloseTo(0.2);
    });

    it('stretches to a pace later than the target', () => {
        const ribbon = ribbonLayout(milestone({ projectedOn: '2027-08-25' }), TODAY);
        expect(ribbon.end).toBe('2027-08-25');
        expect(ribbon.paceX).toBe(1);
        expect(ribbon.targetX).toBeCloseTo(150 / 300);
    });

    it('lists undated checkpoints apart and has no plan without a target date', () => {
        const ribbon = ribbonLayout(milestone({ targetDate: null, checkpoints: [checkpoint({ targetDate: null })] }), TODAY);
        expect(ribbon.undated).toHaveLength(1);
        expect(ribbon.checkpoints).toEqual([]);
        expect(ribbon.plannedShare).toBeNull();
    });
});

describe('progress against plan', () => {
    it('compares progress with the share of planned time gone', () => {
        const ribbon = ribbonLayout(milestone(), TODAY);
        expect(planText(milestone({ progress: 0.5 }), ribbon)).toBe('30% ahead of plan');
        expect(planText(milestone({ progress: 0.22 }), ribbon)).toBe('on plan');
        expect(planText(milestone({ progress: 0.1 }), ribbon)).toBe('10% behind plan');
    });
});

describe('pace text', () => {
    const date = (value: string) => value;

    it('says how late recent pace would finish', () => {
        expect(paceText(milestone({ projectedOn: '2027-04-25' }), date)).toBe('At recent pace: 2027-04-25, 4 weeks after the target');
        expect(paceText(milestone({ projectedOn: '2027-03-01' }), date)).toBe('At recent pace: 2027-03-01, in time');
    });

    it('explains when there is nothing to project', () => {
        expect(paceText(milestone(), date)).toBe('No recent progress to project from');
        expect(paceText(milestone({ checkpoints: [] }), date)).toBe('Add checkpoints to see a pace');
    });
});
