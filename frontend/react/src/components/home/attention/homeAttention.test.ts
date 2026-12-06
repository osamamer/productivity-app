import { describe, expect, it } from 'vitest';
import { makeTask } from '../../../test/fakeBackend';
import type { MentalThread } from '../../../types/MentalThread';
import { attentionText } from './attentionText';
import { attentionQueue, type AttentionInput, homeAttention } from './attentionModel';

const TODAY = '2026-11-26';
const NOW = new Date(`${TODAY}T10:00:00`);

function thread(overrides: Partial<MentalThread> & Pick<MentalThread, 'id'>): MentalThread {
    return {
        title: `Thread ${overrides.id}`, description: null, status: 'OPEN', attentionState: 'PENDING',
        desiredResolution: null, closureType: null, resolutionSummary: null, openedAt: '2026-11-20T09:00:00Z',
        targetCloseDate: null, hardDeadlineDate: null, nextReviewDate: null, closedAt: null, currentMentalLoad: 3,
        createdAt: '2026-11-20T09:00:00Z', updatedAt: '2026-11-25T09:00:00Z', ...overrides,
    };
}

const input = (overrides: Partial<AttentionInput>): AttentionInput => ({
    now: NOW, homeDayKey: TODAY, olderTasks: [], todayTasks: [], postponed: [], threads: [], ...overrides,
});
const ids = (overrides: Partial<AttentionInput>) => homeAttention(input(overrides)).map(item => item.id);

describe('homeAttention', () => {
    it('has nothing to say on a quiet day', () => {
        expect(homeAttention(input({}))).toEqual([]);
    });

    it('puts an important task left from yesterday first', () => {
        const rent = makeTask({ taskId: 'rent', name: 'Pay rent', importance: 9, scheduledPerformDateTime: '2026-11-25T09:00:00' });
        const review = thread({ id: 'job', nextReviewDate: TODAY });
        const [first] = homeAttention(input({ olderTasks: [rent], threads: [review] }));

        expect(first).toMatchObject({ kind: 'overdue', id: 'task:rent', daysLate: 1 });
        expect(attentionText(first).title).toBe('“Pay rent” is still open from yesterday');
    });

    it('leaves low-priority leftovers alone and ranks medium ones below high', () => {
        const low = makeTask({ taskId: 'low', name: 'Low', importance: 2, scheduledPerformDateTime: '2026-11-24T09:00:00' });
        const medium = makeTask({ taskId: 'medium', name: 'Medium', importance: 5, scheduledPerformDateTime: '2026-11-20T09:00:00' });
        const high = makeTask({ taskId: 'high', name: 'High', importance: 8, scheduledPerformDateTime: '2026-11-25T09:00:00' });

        expect(ids({ olderTasks: [low, medium, high] })).toEqual(['task:high', 'task:medium']);
    });

    it('mentions a timed task starting within the hour, but not an untimed one or one already started', () => {
        const soon = makeTask({ taskId: 'soon', name: 'Call', scheduledPerformDateTime: `${TODAY}T10:40:00` });
        const later = makeTask({ taskId: 'later', name: 'Later', scheduledPerformDateTime: `${TODAY}T12:00:00` });
        const untimed = makeTask({ taskId: 'untimed', name: 'Any time', scheduledPerformDateTime: `${TODAY}T00:00:00` });
        const started = makeTask({ taskId: 'started', name: 'Started', scheduledPerformDateTime: `${TODAY}T09:30:00` });
        const done = makeTask({ taskId: 'done', name: 'Done', completed: true, scheduledPerformDateTime: `${TODAY}T10:20:00` });
        const [item] = homeAttention(input({ todayTasks: [soon, later, untimed, started, done] }));

        expect(ids({ todayTasks: [soon, later, untimed, started, done] })).toEqual(['task:soon']);
        expect(attentionText(item)).toMatchObject({ title: '“Call” is at 10:40', text: 'That’s in 40 minutes.' });
    });

    it('leaves out a task created for the coming hour, since it was only just put there', () => {
        const justMade = makeTask({ taskId: 'just-made', name: 'Stretch', creationDateTime: `${TODAY}T09:55:00`, scheduledPerformDateTime: `${TODAY}T10:00:00` });
        const plannedEarlier = makeTask({ taskId: 'planned', name: 'Call', creationDateTime: `${TODAY}T08:00:00`, scheduledPerformDateTime: `${TODAY}T10:30:00` });

        expect(ids({ todayTasks: [justMade, plannedEarlier] })).toEqual(['task:planned']);
    });

    it('brings up threads by their strongest reason: deadline, review, load, then quiet for two weeks', () => {
        const items = homeAttention(input({
            threads: [
                thread({ id: 'stale', updatedAt: '2026-11-05T09:00:00Z' }),
                thread({ id: 'heavy', currentMentalLoad: 8 }),
                thread({ id: 'review', nextReviewDate: '2026-11-24', currentMentalLoad: 9 }),
                thread({ id: 'deadline', hardDeadlineDate: '2026-11-27', nextReviewDate: TODAY }),
                thread({ id: 'calm' }),
                thread({ id: 'closed', status: 'CLOSED', currentMentalLoad: 10 }),
            ],
        }));

        expect(items.map(item => item.kind === 'thread' && `${item.thread.id}:${item.reason}`)).toEqual([
            'deadline:deadline', 'review:review', 'heavy:heavy', 'stale:stale',
        ]);
        expect(attentionText(items[0]).text).toBe('Its deadline is tomorrow.');
    });

    it('offers a task that keeps moving, once, under its strongest reason', () => {
        const taxes = makeTask({ taskId: 'taxes', name: 'Taxes', importance: 9, scheduledPerformDateTime: '2026-11-25T09:00:00' });
        const items = homeAttention(input({
            olderTasks: [taxes],
            postponed: [{ taskId: 'taxes', name: 'Taxes', times: 5 }, { taskId: 'gym', name: 'Gym', times: 4 }],
        }));

        expect(items.map(item => `${item.id}:${item.kind}`)).toEqual(['task:taxes:overdue', 'task:gym:postponed']);
    });

    it('leaves out what was hidden today and what a nudge already speaks about', () => {
        const rent = makeTask({ taskId: 'rent', name: 'Pay rent', importance: 9, scheduledPerformDateTime: '2026-11-25T09:00:00' });
        const call = makeTask({ taskId: 'call', name: 'Call', importance: 9, scheduledPerformDateTime: '2026-11-25T09:00:00' });

        expect(ids({ olderTasks: [rent, call], dismissed: new Set(['task:rent']) })).toEqual(['task:call']);
        expect(ids({ olderTasks: [rent, call], skipTaskIds: new Set(['call']) })).toEqual(['task:rent']);
    });

    it('never words a card as a count of failures', () => {
        const old = makeTask({ taskId: 'old', name: 'Old', importance: 9, scheduledPerformDateTime: '2026-11-01T09:00:00' });
        const [item] = homeAttention(input({ olderTasks: [old] }));
        expect(attentionText(item).title).toBe('“Old” is still open from a while ago');
    });
});

describe('attentionQueue', () => {
    const items = homeAttention(input({
        threads: [thread({ id: 'a', currentMentalLoad: 9 }), thread({ id: 'b', nextReviewDate: TODAY }), thread({ id: 'c', hardDeadlineDate: TODAY })],
    }));

    it('shows items by rank until some are passed over', () => {
        expect(attentionQueue(items, []).map(item => item.id)).toEqual(['thread:c', 'thread:b', 'thread:a']);
    });

    it('moves passed items to the back in the order they were passed, so "next" goes round', () => {
        expect(attentionQueue(items, ['thread:c']).map(item => item.id)).toEqual(['thread:b', 'thread:a', 'thread:c']);
        expect(attentionQueue(items, ['thread:c', 'thread:b', 'thread:a']).map(item => item.id))
            .toEqual(['thread:c', 'thread:b', 'thread:a']);
    });

    it('forgets passes for items that are gone', () => {
        expect(attentionQueue(items, ['thread:gone']).map(item => item.id)).toEqual(['thread:c', 'thread:b', 'thread:a']);
    });
});
