import { describe, expect, it } from 'vitest';
import { NO_REPEAT } from '../../../../../shared/repeatRule.ts';
import { atDefaultTaskTime, DEFAULT_TASK_TIME, emptyWhenDraft, scheduleOf, whenDraftFromSchedule } from '../../../../../shared/whenDraft.ts';

describe('default task time', () => {
    it('is ten in the morning unless the account chose another time', () => {
        expect(DEFAULT_TASK_TIME).toBe('10:00');
        expect(atDefaultTaskTime('2026-11-27')).toBe('2026-11-27T10:00:00');
        expect(atDefaultTaskTime('2026-11-27', '07:30')).toBe('2026-11-27T07:30:00');
    });

    it('is the time an undated task gets once it is given a day', () => {
        const undated = whenDraftFromSchedule(null, null, NO_REPEAT, false, '08:15');
        expect(undated.time).toBe('08:15');
        expect(scheduleOf({ ...undated, date: '2026-11-27' })).toBe('2026-11-27T08:15:00');
        expect(emptyWhenDraft().time).toBe('10:00');
    });

    it('never replaces a time the task already has', () => {
        expect(whenDraftFromSchedule('2026-11-27T16:45:00', null, NO_REPEAT, false, '08:15').time).toBe('16:45');
    });
});
