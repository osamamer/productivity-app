import { describe, expect, it } from 'vitest';
import type { Checkpoint, Milestone } from '../../types/Path';
import { activeMilestone, brightUntilY, checkpointMarks, milestoneMarks, nearRingLabel, paceMarks, stepLabelPlaces } from './milestoneLayout';
import { checkpointLabel, checkpointMetricText, milestoneSubtitle, stepSummary } from './milestoneText';
import { SOMEDAY_Y, timeScale, TODAY_Y, WEEK_PX } from './roadLayout';

const scale = timeScale('2026-11-22', 52);

function checkpoint(overrides: Partial<Checkpoint> = {}): Checkpoint {
    return {
        id: 'c', projectId: 'p', name: 'Act II done', targetDate: '2027-02-25', displayOrder: 0,
        metric: { statDefinitionId: 'words', statName: 'Words', unit: 'words', valueSource: 'VALUE', valueType: 'NUMBER',
            aggregation: 'SUM', countFrom: '2026-11-01', baseline: 70_100, targetValue: 99_000, falling: false },
        current: 72_100, progress: 0.73, reachedOn: null, projectedOn: null, taskCount: 0, completedTaskCount: 0, ...overrides,
    };
}

function milestone(id: string, overrides: Partial<Milestone> = {}): Milestone {
    return {
        id, projectId: `project-${id}`, name: id, targetDate: null, displayOrder: 0, done: false, doneOn: null,
        progress: 0, projectedOn: null, taskCount: 0, completedTaskCount: 0, checkpoints: [], ...overrides,
    };
}

describe('milestone rings', () => {
    it('put the first open milestone ahead as the active one, at its date', () => {
        const marks = milestoneMarks([milestone('rewrite', { targetDate: '2026-12-13' }), milestone('edit', { targetDate: '2027-03-07' })], scale);
        expect(marks.map(mark => mark.kind)).toEqual(['active', 'future']);
        expect(marks[0].y).toBe(TODAY_Y - 2 * WEEK_PX);
    });

    it('stack undated milestones in the Someday zone in their order', () => {
        const marks = milestoneMarks([milestone('edit'), milestone('publish')], scale);
        expect(marks.map(mark => mark.kind)).toEqual(['someday', 'someday']);
        expect(marks[0].y).toBeLessThan(SOMEDAY_Y);
        expect(marks[1].y).toBeLessThan(marks[0].y);
        expect(marks[1].y).toBeGreaterThan(0);
    });

    it('fit many Someday milestones above the zone', () => {
        const many = Array.from({ length: 8 }, (_, index) => milestone(`m${index}`));
        milestoneMarks(many, scale).forEach(mark => expect(mark.y).toBeGreaterThan(0));
    });

    it('draw done milestones on the past road on the day they were done', () => {
        const marks = milestoneMarks([milestone('10k', { done: true, doneOn: '2026-11-15' })], scale);
        expect(marks).toEqual([expect.objectContaining({ kind: 'done', y: TODAY_Y + 2 * WEEK_PX })]);
    });

    it('leave out done milestones older than the drawn past', () => {
        expect(milestoneMarks([milestone('old', { done: true, doneOn: '2020-01-01' })], scale)).toEqual([]);
    });

    it('skip done milestones when choosing the active one', () => {
        expect(activeMilestone([milestone('a', { done: true }), milestone('b')])?.id).toBe('b');
    });

    it('brighten the future road up to the active ring', () => {
        const marks = milestoneMarks([milestone('rewrite', { targetDate: '2027-07-22' })], scale);
        expect(brightUntilY(marks)).toBe(marks[0].y);
        expect(brightUntilY([])).toBe(TODAY_Y);
    });
});

describe('checkpoint ticks', () => {
    it('mark dated checkpoints of open milestones only', () => {
        const open = milestone('rewrite', { checkpoints: [checkpoint(), checkpoint({ id: 'undated', targetDate: null })] });
        const done = milestone('old', { done: true, doneOn: '2026-11-01', checkpoints: [checkpoint({ id: 'past' })] });
        expect(checkpointMarks([open, done], scale).map(mark => mark.checkpoint.id)).toEqual(['c']);
    });
});

describe('pace markers', () => {
    it('show where recent pace would reach a milestone when that is after its date', () => {
        const late = milestone('rewrite', { targetDate: '2027-07-22', projectedOn: '2027-10-22' });
        const onTime = milestone('edit', { targetDate: '2027-07-22', projectedOn: '2027-06-01', displayOrder: 1 });
        expect(paceMarks([late, onTime], scale)).toEqual([expect.objectContaining({ key: 'm-rewrite', milestone: true, projectedOn: '2027-10-22' })]);
    });

    it('show late checkpoints of the active milestone only', () => {
        const active = milestone('rewrite', { checkpoints: [checkpoint({ projectedOn: '2027-03-30' }), checkpoint({ id: 'done', projectedOn: '2027-04-01', reachedOn: '2026-11-20' })] });
        const later = milestone('edit', { checkpoints: [checkpoint({ id: 'later', projectedOn: '2027-05-01' })] });
        expect(paceMarks([active, later], scale).map(mark => mark.key)).toEqual(['c-c']);
    });

    it('leave out projections beyond the drawn future', () => {
        expect(paceMarks([milestone('far', { targetDate: '2027-01-01', projectedOn: '2031-01-01' })], scale)).toEqual([]);
    });
});

describe('labels near rings', () => {
    it('are close enough to clash within a ring label’s two lines', () => {
        expect(nearRingLabel(520, [500])).toBe(true);
        expect(nearRingLabel(540, [500])).toBe(false);
        expect(nearRingLabel(100, [])).toBe(false);
    });
});

describe('step labels on the builder road', () => {
    it('hide a step label that would sit on a destination’s label', () => {
        // The last step is often due the same day as its destination.
        expect(stepLabelPlaces([{ id: 'last', y: 500 }], [500]).get('last')).toBeNull();
        expect(stepLabelPlaces([{ id: 'clear', y: 540 }], [500]).get('clear')).toBe(540);
    });

    it('nudge step labels apart, and give up on a crowded one', () => {
        const places = stepLabelPlaces([{ id: 'a', y: 300 }, { id: 'b', y: 306 }, { id: 'c', y: 309 }], []);
        expect(places.get('a')).toBe(300);
        expect(places.get('b')).toBe(314);
        expect(places.get('c')).toBeNull();
    });
});

describe('milestone text', () => {
    it('describes rings by progress and date, done date, or as not planned', () => {
        expect(milestoneSubtitle(milestone('a', { targetDate: '2027-07-22', progress: 0.49 }))).toBe('49% · Jul 22');
        expect(milestoneSubtitle(milestone('a', { done: true, doneOn: '2026-06-20' }))).toBe('Done · Jun 20');
        expect(milestoneSubtitle(milestone('a'))).toBe('not planned yet');
    });

    it('sums a step up as reached, or by its metric, with currency first', () => {
        expect(stepSummary(checkpoint({ reachedOn: '2026-03-12' }))).toBe('Reached Mar 12');
        const savings = checkpoint({ current: 7300, metric: { ...checkpoint().metric, unit: '€', aggregation: 'LATEST', targetValue: 9000 } });
        expect(checkpointMetricText(savings)).toBe('€7.3k of €9k');
    });

    it('labels a checkpoint tick with its name, date and progress', () => {
        expect(checkpointLabel(checkpoint())).toBe('Act II done · Feb 25 · 72k of 99k words');
        expect(checkpointLabel(checkpoint({ reachedOn: '2026-11-24' }))).toBe('Act II done · Feb 25 · ✓ reached Nov 24');
    });
});
