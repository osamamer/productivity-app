import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { renderPage } from '../../test/renderPage';
import { API } from '../../test/server';
import type { StatDefinition, StatEntry } from '../../types/Stats';

const READING = { id: 'reading', name: 'Reading', type: 'DURATION', morality: 'NEUTRAL' } as StatDefinition;

async function renderDots(entries: StatEntry[] = []) {
    const recorded: unknown[] = [];
    await renderPage(async () => {
        const { StatRecentDots } = await import('./StatRecentDots');
        return <StatRecentDots definition={READING} refreshKey={0} />;
    }, {
        handlers: [
            http.get(`${API}/api/v1/stats/entries`, () => HttpResponse.json(entries)),
            http.post(`${API}/api/v1/stats/entries`, async ({ request }) => {
                const body = await request.json() as Record<string, unknown>;
                recorded.push(body);
                return HttpResponse.json({ id: 'saved', userId: 'me', ...body });
            }),
        ],
    });
    return recorded;
}

describe('StatRecentDots with a duration stat', () => {
    it('logs hours and minutes with Enter and shows the day as hours and minutes', async () => {
        const recorded = await renderDots();

        await userEvent.click(await screen.findByLabelText(/Nov 26: No entry/));
        await userEvent.type(screen.getByRole('textbox', { name: 'Reading hours' }), '1');
        await userEvent.type(screen.getByRole('textbox', { name: 'Reading minutes' }), '30{Enter}');

        await waitFor(() => expect(recorded).toEqual([expect.objectContaining({ date: '2026-11-26', value: 90 })]));
        expect(await screen.findByLabelText(/Nov 26: 1h 30m/)).toBeInTheDocument();
    });

    it('reads minutes past an hour as part of the next hour', async () => {
        const recorded = await renderDots();

        await userEvent.click(await screen.findByLabelText(/Nov 26: No entry/));
        await userEvent.type(screen.getByRole('textbox', { name: 'Reading minutes' }), '95{Enter}');

        await waitFor(() => expect(recorded).toEqual([expect.objectContaining({ value: 95 })]));
        expect(await screen.findByLabelText(/Nov 26: 1h 35m/)).toBeInTheDocument();
    });

    it('marks the empty fields red instead of saving nothing for a day without an entry', async () => {
        const recorded = await renderDots();

        await userEvent.click(await screen.findByLabelText(/Nov 26: No entry/));
        await userEvent.click(screen.getByRole('button', { name: 'Save' }));

        expect(screen.getByRole('textbox', { name: 'Reading hours' })).toHaveAttribute('aria-invalid', 'true');
        expect(screen.getByRole('textbox', { name: 'Reading minutes' })).toHaveAttribute('aria-invalid', 'true');
        expect(recorded).toEqual([]);

        await userEvent.type(screen.getByRole('textbox', { name: 'Reading hours' }), '2');
        expect(screen.getByRole('textbox', { name: 'Reading hours' })).toHaveAttribute('aria-invalid', 'false');
    });

    it('opens a logged day with its value in hours and minutes', async () => {
        await renderDots([{
            id: 'e1', userId: 'me', statDefinitionId: 'reading', date: '2026-11-25', value: 135, status: 'RECORDED',
        } as StatEntry]);

        await userEvent.click(await screen.findByLabelText(/Nov 25: 2h 15m/));

        expect(screen.getByRole('textbox', { name: 'Reading hours' })).toHaveValue('2');
        expect(screen.getByRole('textbox', { name: 'Reading minutes' })).toHaveValue('15');
    });
});
