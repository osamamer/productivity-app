import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { renderHome } from '../../../test/renderHome';
import { API } from '../../../test/server';
import type { MentalThread } from '../../../types/MentalThread';

const NOW = '2026-11-26T15:00:00';
const LOADED = { timeout: 10_000 };

const thread = (id: string, title: string, load: number, extra: Partial<MentalThread> = {}): MentalThread => ({
    id, title, description: null, status: 'OPEN', attentionState: 'RUMINATING', desiredResolution: null,
    closureType: null, resolutionSummary: null, openedAt: '2026-11-01T09:00:00Z', targetCloseDate: null,
    hardDeadlineDate: null, nextReviewDate: null, closedAt: null, currentMentalLoad: load,
    createdAt: '2026-11-01T09:00:00Z', updatedAt: '2026-11-24T09:00:00Z', ...extra,
});

const withThreads = (threads: MentalThread[]) => renderHome({
    now: NOW,
    handlers: [http.get(`${API}/api/v1/mental-threads`, () => HttpResponse.json(threads))],
});

describe('Home hanging threads', () => {
    it('hangs the open threads from the corner, saying their state and load', async () => {
        await withThreads([
            thread('move', 'Moving flats', 8),
            thread('visa', 'Visa renewal', 3, { attentionState: 'PENDING' }),
            thread('done', 'Old worry', 9, { status: 'CLOSED' }),
        ]);

        expect(await screen.findByRole('button', { name: 'Moving flats: Ruminating, load 8 of 10' }, LOADED)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Visa renewal: Pending, load 3 of 10' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Old worry/ })).not.toBeInTheDocument();
    });

    it('hides them on this device, leaving a stub that brings them back', async () => {
        const user = userEvent.setup();
        await withThreads([thread('move', 'Moving flats', 8)]);

        await user.click(await screen.findByRole('button', { name: 'Hide threads' }, LOADED));
        expect(screen.queryByRole('button', { name: /Moving flats/ })).not.toBeInTheDocument();
        expect(window.localStorage.getItem('homeThreadsHidden')).toBe('true');

        await user.click(screen.getByRole('button', { name: 'Show threads' }));
        expect(screen.getByRole('button', { name: /Moving flats/ })).toBeInTheDocument();
    });
});
