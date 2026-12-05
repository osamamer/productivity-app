import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderPage } from '../../test/renderPage';
import { API } from '../../test/server';
import type { Activity, ActivityInput } from '../../types/Activity';
import type { ActivitySession } from '../../types/ActivitySession';

afterEach(() => vi.useRealTimers());

/** Home's leisure side in the evening, with an activity store the tests can read. */
async function renderLeisure(activities: Activity[], handlers: NonNullable<NonNullable<Parameters<typeof renderPage>[1]>['handlers']> = []) {
    const stored = [...activities];
    await renderPage(async () => {
        const { HomePage } = await import('../../pages/HomePage');
        return <HomePage />;
    }, {
        now: '2026-11-26T21:00:00',
        path: '/home?mode=leisure',
        handlers: [
            http.get(`${API}/api/v1/activities`, () => HttpResponse.json(stored)),
            http.post(`${API}/api/v1/activities`, async ({ request }) => {
                const input = await request.json() as ActivityInput;
                const created = { id: `activity-${stored.length + 1}`, name: '', color: 'slate', displayOrder: 0, ...input } as Activity;
                stored.push(created);
                return HttpResponse.json(created);
            }),
            ...handlers,
        ],
    });
    return stored;
}

describe('Leisure', () => {
    it('shows each activity as a card, opening its settings on a click instead of asking to log it', async () => {
        const user = userEvent.setup();
        await renderLeisure([{ id: 'games', name: 'Games', color: 'teal', displayOrder: 0 }]);

        await user.click(await screen.findByRole('button', { name: 'Games' }));

        const settings = await screen.findByRole('dialog');
        expect(within(settings).getByLabelText('Name')).toHaveValue('Games');
        expect(within(settings).getByRole('button', { name: 'Timer' })).toBeInTheDocument();
    });

    it('suggests things to do in the evening that you do not do yet, and adds one in a click', async () => {
        const user = userEvent.setup();
        const stored = await renderLeisure([{ id: 'reading', name: 'Reading', color: 'blue', displayOrder: 0 }]);

        expect(await screen.findByRole('button', { name: 'Add Games' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Add Read' })).not.toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Add Games' }));

        await waitFor(() => expect(stored.map(activity => activity.name)).toContain('Games'));
        expect(await screen.findByRole('button', { name: 'Games' })).toBeInTheDocument();
    });

    it('counts only today’s part of a timer left running since yesterday evening', async () => {
        const running: ActivitySession = {
            id: 'timer-1', activityId: 'games', eventId: null, title: 'Games',
            startedAt: new Date('2026-11-25T20:00:00').toISOString(), endedAt: null, pausedAt: null, pausedMillis: 0,
            targetEndAt: new Date('2026-11-25T20:30:00').toISOString(), elapsedSeconds: 25 * 3600, active: true, paused: false,
        };
        await renderLeisure([{ id: 'games', name: 'Games', color: 'teal', displayOrder: 0 }], [
            http.get(`${API}/api/v1/activity-sessions/current`, () => HttpResponse.json(running)),
        ]);

        const card = await screen.findByRole('button', { name: 'Games' });
        await waitFor(() => expect(card).toHaveTextContent('21h today'));
        expect(card).not.toHaveTextContent('25h');
    });
});
