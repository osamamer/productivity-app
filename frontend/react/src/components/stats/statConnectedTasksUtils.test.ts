import { describe, expect, it } from 'vitest';
import { StatLinkedSeries } from '../../types/Stats';
import { describeRepeat, hasCompetingRepeatingTasks, visibleSeries } from './statConnectedTasksUtils';

function series(overrides: Partial<StatLinkedSeries> = {}): StatLinkedSeries {
    return {
        seriesId: 's1', name: 'Gym', reason: 'REPEATING_TASK', statsOwnRepeatingTask: true, active: true,
        recurrenceFrequency: 'DAILY', recurrenceInterval: null, recurrenceUnit: null, recurrenceDaysOfWeek: [],
        nextAt: null, upcomingCount: 3, completedCount: 0, ...overrides,
    };
}

describe('describeRepeat', () => {
    it('names a daily series plainly', () => {
        expect(describeRepeat(series())).toBe('Every day');
    });

    it('lists weekly days starting on Sunday', () => {
        expect(describeRepeat(series({
            recurrenceFrequency: 'CUSTOM', recurrenceInterval: 1, recurrenceUnit: 'WEEKS',
            recurrenceDaysOfWeek: ['THURSDAY', 'MONDAY', 'SUNDAY'],
        }))).toBe('Every week on Sun, Mon, Thu');
    });

    it('mentions an interval above one', () => {
        expect(describeRepeat(series({
            recurrenceFrequency: 'CUSTOM', recurrenceInterval: 2, recurrenceUnit: 'WEEKS', recurrenceDaysOfWeek: ['FRIDAY'],
        }))).toBe('Every 2 weeks on Fri');
    });
});

describe('visibleSeries', () => {
    it('hides stopped series with nothing upcoming', () => {
        const linked = {
            series: [series(), series({ seriesId: 'old', active: false, upcomingCount: 0 })], tasks: [], lookalikeSeries: [],
        };
        expect(visibleSeries(linked).map(item => item.seriesId)).toEqual(['s1']);
    });
});

describe('hasCompetingRepeatingTasks', () => {
    it('is true when two active series feed the stat', () => {
        expect(hasCompetingRepeatingTasks({
            series: [series(), series({ seriesId: 's2', reason: 'PLANNED', statsOwnRepeatingTask: false })], tasks: [], lookalikeSeries: [],
        })).toBe(true);
    });

    it('is false for a single repeating task', () => {
        expect(hasCompetingRepeatingTasks({ series: [series()], tasks: [], lookalikeSeries: [] })).toBe(false);
    });
});
