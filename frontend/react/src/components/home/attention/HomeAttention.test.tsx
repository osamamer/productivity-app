import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeTask } from '../../../test/fakeBackend';
import { renderHome } from '../../../test/renderHome';
import { API } from '../../../test/server';
import type { MentalThread } from '../../../types/MentalThread';

const TODAY = '2026-11-26';
const YESTERDAY = '2026-11-25';
const NOW = `${TODAY}T15:00:00`;
// Home loads several things first, which is slow on a busy machine.
const LOADED = { timeout: 10_000 };

afterEach(() => vi.useRealTimers());

const rent = () => makeTask({ taskId: 'rent', name: 'Pay rent', importance: 9, scheduledPerformDateTime: `${YESTERDAY}T09:00:00` });
const card = () => screen.findByRole('region', { name: 'Worth a look' }, LOADED);

describe('Home attention', () => {
    it('brings back an important task from yesterday and does it today', async () => {
        const user = userEvent.setup();
        const backend = await renderHome({ now: NOW, tasks: [rent()] });

        const shown = await card();
        expect(within(shown).getByText('“Pay rent” is still open from yesterday')).toBeInTheDocument();
        await user.click(within(shown).getByRole('button', { name: 'Do it today' }));

        await waitFor(() => expect(screen.queryByRole('region', { name: 'Worth a look' })).not.toBeInTheDocument(), LOADED);
        expect(backend.tasks.find(task => task.taskId === 'rent')?.scheduledPerformDateTime).toBe(`${TODAY}T09:00:00`);
    });

    it('closes every suggestion for the rest of the day', async () => {
        const user = userEvent.setup();
        const call = () => makeTask({ taskId: 'call', name: 'Call the bank', importance: 6, scheduledPerformDateTime: `${YESTERDAY}T11:00:00` });
        await renderHome({ now: NOW, tasks: [rent(), call()] });
        await user.click(within(await card()).getByRole('button', { name: 'Hide all for today' }));
        expect(screen.queryByRole('region', { name: 'Worth a look' })).not.toBeInTheDocument();

        const stored = window.localStorage.getItem('claritard:home-attention-hidden');
        cleanup();
        window.localStorage.setItem('claritard:home-attention-hidden', stored ?? '');
        const soon = makeTask({ taskId: 'train', name: 'Catch the train', scheduledPerformDateTime: `${TODAY}T16:30:00` });
        await renderHome({ now: `${TODAY}T16:00:00`, tasks: [rent(), call(), soon] });

        expect(await screen.findByText('Catch the train', {}, LOADED)).toBeInTheDocument();
        expect(screen.queryByRole('region', { name: 'Worth a look' })).not.toBeInTheDocument();
    });

    it('goes round the suggestions with next', async () => {
        const user = userEvent.setup();
        const call = makeTask({ taskId: 'call', name: 'Call the bank', importance: 8, scheduledPerformDateTime: `${YESTERDAY}T11:00:00` });
        await renderHome({ now: NOW, tasks: [rent(), call] });

        const first = await card();
        expect(within(first).getByText('“Call the bank” is still open from yesterday')).toBeInTheDocument();
        await user.click(within(first).getByRole('button', { name: 'Next (1 more)' }));
        expect(within(await card()).getByText('“Pay rent” is still open from yesterday')).toBeInTheDocument();
        await user.click(within(await card()).getByRole('button', { name: 'Next (1 more)' }));
        expect(within(await card()).getByText('“Call the bank” is still open from yesterday')).toBeInTheDocument();
    });

    it('points at a thread due for a look', async () => {
        const thread: MentalThread = {
            id: 'move', title: 'Moving flats', description: null, status: 'OPEN', attentionState: 'PLANNED',
            desiredResolution: null, closureType: null, resolutionSummary: null, openedAt: '2026-11-01T09:00:00Z',
            targetCloseDate: null, hardDeadlineDate: null, nextReviewDate: TODAY, closedAt: null, currentMentalLoad: 4,
            createdAt: '2026-11-01T09:00:00Z', updatedAt: '2026-11-24T09:00:00Z',
        };
        await renderHome({
            now: NOW,
            handlers: [http.get(`${API}/api/v1/mental-threads`, () => HttpResponse.json([thread]))],
        });

        const shown = await card();
        expect(within(shown).getByText('Moving flats')).toBeInTheDocument();
        expect(within(shown).getByRole('button', { name: 'Open threads' })).toBeInTheDocument();
    });

    it('waits while the morning question is asked', async () => {
        await renderHome({
            now: `${TODAY}T09:30:00`,
            tasks: [rent()],
            handlers: [http.get(`${API}/api/v1/nudges/:date`, ({ params }) => HttpResponse.json({
                date: params.date, morning: null, recent: [], postponedTasks: [],
                preference: { enabled: true, dailyLimit: 3, forMe: true, drift: true, path: false, postponed: true },
            }))],
        });

        expect(await screen.findByText('What’s just for you today?', {}, LOADED)).toBeInTheDocument();
        expect(screen.queryByRole('region', { name: 'Worth a look' })).not.toBeInTheDocument();
    });
});
