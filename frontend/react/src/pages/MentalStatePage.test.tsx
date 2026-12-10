import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderPage } from '../test/renderPage';
import { API } from '../test/server';

const LOADED = { timeout: 10_000 };

afterEach(() => vi.useRealTimers());

describe('Mental state page', () => {
    it('shows the result in place of the questions as soon as it is saved', async () => {
        const user = userEvent.setup();
        await renderPage(async () => {
            const { MentalStatePage } = await import('./MentalStatePage');
            return <MentalStatePage />;
        }, {
            path: '/mental-state',
            handlers: [
                http.get(`${API}/api/v1/mental-state/check-ins`, () => HttpResponse.json([])),
                // Stamped after the page's last clock tick, as a real save is.
                http.post(`${API}/api/v1/mental-state/check-ins`, () => HttpResponse.json({
                    id: 'now', recordedAt: new Date(Date.now() + 1_000).toISOString(), goal: 'LEISURE',
                    state: 'Ready', suggestedActions: [],
                })),
            ],
        });

        await user.click(await screen.findByLabelText(/leisure/i, {}, LOADED));
        await user.click(screen.getByRole('button', { name: 'See my state' }));

        expect(await screen.findByText('Your current state', {}, LOADED)).toBeInTheDocument();
        expect(screen.queryByText('How are you right now?')).not.toBeInTheDocument();
    });
});
