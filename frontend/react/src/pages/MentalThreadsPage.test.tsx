import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeTask } from '../test/fakeBackend';
import { renderPage } from '../test/renderPage';
import { API } from '../test/server';
import type { MentalThread } from '../types/MentalThread';

const LOADED = { timeout: 10_000 };

afterEach(() => vi.useRealTimers());

const thread: MentalThread = {
    id: 'move', title: 'Moving flats', description: null, status: 'OPEN', attentionState: 'PLANNED',
    desiredResolution: null, closureType: null, resolutionSummary: null, openedAt: '2026-11-01T09:00:00Z',
    targetCloseDate: null, hardDeadlineDate: null, nextReviewDate: null, closedAt: null, currentMentalLoad: 4,
    createdAt: '2026-11-01T09:00:00Z', updatedAt: '2026-11-24T09:00:00Z',
};

const threadHandlers = [
    http.get(`${API}/api/v1/mental-threads`, () => HttpResponse.json([thread])),
    http.get(`${API}/api/v1/mental-threads/summary`, () => HttpResponse.json({
        totalLoad: 4, openCount: 1, highLoadCount: 0, actingCount: 0, ruminatingCount: 0,
        plannedCount: 1, pendingCount: 0, capacityToday: null,
    })),
    http.get(`${API}/api/v1/mental-threads/move/load-history`, () => HttpResponse.json([])),
];

describe('Thread next actions', () => {
    it('shows a new one before the server answers, and keeps its row when it does', async () => {
        const user = userEvent.setup();
        let answer = () => {};
        const slowCreate = http.post(`${API}/api/v1/tasks`, async () => {
            await new Promise<void>(resolve => { answer = resolve; });
            return HttpResponse.json(makeTask({ taskId: 'saved', name: 'Book a van', mentalThreadId: 'move' }));
        });
        await renderPage(async () => {
            const { MentalThreadsPage } = await import('./MentalThreadsPage');
            return <MentalThreadsPage />;
        }, { path: '/mental-threads', handlers: [slowCreate, ...threadHandlers] });

        await user.type(await screen.findByPlaceholderText('Next Action...', {}, LOADED), 'Book a van{Enter}');

        const row = await screen.findByText('Book a van');
        answer();
        await vi.waitFor(() => expect(document.querySelector('[data-task-id="saved"]')).not.toBeNull(), LOADED);
        expect(row.isConnected).toBe(true);
    });
});
