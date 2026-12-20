import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { renderPage } from '../../test/renderPage';
import { API } from '../../test/server';
import type { StatDefinition, StatEntry } from '../../types/Stats';

function entry(definitionId: string, date: string, value: number): StatEntry {
    return { id: `${definitionId}-${date}`, userId: 'me', statDefinitionId: definitionId, date, value, status: 'RECORDED' } as StatEntry;
}

async function renderWeek(definition: StatDefinition, entries: StatEntry[]) {
    const recorded: Array<Record<string, unknown>> = [];
    await renderPage(async () => {
        const { StatLineChart } = await import('./StatLineChart');
        return <StatLineChart definition={definition} dateRange={7} periodMode="last" periodOffset={0} refreshKey={0} />;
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

describe('StatLineChart for a time-of-day stat over a week', () => {
    const coffee = { id: 'coffee', name: 'First coffee', type: 'TIME', morality: 'NEUTRAL' } as StatDefinition;

    it('zooms the axis to the morning hours the times fall in, with short clock labels', async () => {
        await renderWeek(coffee, [entry('coffee', '2026-11-24', 7 * 60 + 15), entry('coffee', '2026-11-25', 8 * 60)]);

        expect(await screen.findByLabelText('Tuesday, Nov 24: 7:15 AM')).toBeInTheDocument();
        expect(screen.getByLabelText('Wednesday, Nov 25: 8:00 AM')).toBeInTheDocument();
        expect(screen.getByText('6 AM')).toBeInTheDocument();
        expect(screen.queryByText('12 PM')).not.toBeInTheDocument();
    });

    it('opens the editor on a day with nothing logged', async () => {
        await renderWeek(coffee, [entry('coffee', '2026-11-24', 7 * 60)]);

        await userEvent.click(await screen.findByLabelText('Thursday, Nov 26: not logged, click to log'));

        expect(screen.getByText('Thursday, Nov 26, 2026')).toBeInTheDocument();
        expect(screen.getByLabelText('First coffee value for November 26, 2026')).toBeInTheDocument();
    });
});

describe('StatLineChart for a duration stat over a week', () => {
    const reading = { id: 'reading', name: 'Reading', type: 'DURATION', morality: 'NEUTRAL' } as StatDefinition;

    it('labels the axis in hours and minutes', async () => {
        await renderWeek(reading, [entry('reading', '2026-11-25', 100)]);

        expect(await screen.findByLabelText('Wednesday, Nov 25: 1h 40m')).toBeInTheDocument();
        expect(screen.getByText('1h')).toBeInTheDocument();
        expect(screen.getByText('2h')).toBeInTheDocument();
    });

    it('edits a day in hours and minutes and saves it with Enter', async () => {
        const recorded = await renderWeek(reading, [entry('reading', '2026-11-25', 100)]);

        await userEvent.click(await screen.findByLabelText('Thursday, Nov 26: not logged, click to log'));
        const hours = screen.getByRole('textbox', { name: 'Reading for November 26, 2026 hours' });
        await userEvent.type(hours, '2');
        fireEvent.keyDown(hours, { key: 'Enter' });

        await waitFor(() => expect(recorded).toEqual([expect.objectContaining({ date: '2026-11-26', value: 120 })]));
        expect(await screen.findByLabelText('Thursday, Nov 26: 2h')).toBeInTheDocument();
    });

    it('changes the day, saves and gives feedback once the value is entered, not while it is still being typed', async () => {
        const goal = { ...reading, morality: 'GOOD', goodThreshold: 60 } as StatDefinition;
        const recorded = await renderWeek(goal, []);

        await userEvent.click(await screen.findByLabelText('Thursday, Nov 26: not logged, click to log'));
        const hours = screen.getByRole('textbox', { name: 'Reading for November 26, 2026 hours' });
        await userEvent.type(hours, '2');
        await new Promise(resolve => setTimeout(resolve, 600));
        expect(recorded).toHaveLength(0);
        expect(screen.getByLabelText('Thursday, Nov 26: not logged, click to log')).toBeInTheDocument();
        expect(document.querySelector('.stat-value-pulse')).toBeNull();

        fireEvent.keyDown(hours, { key: 'Enter' });

        await waitFor(() => expect(document.querySelectorAll('.stat-value-pulse')).toHaveLength(1));
        await waitFor(() => expect(recorded).toHaveLength(1));
        expect(await screen.findByLabelText('Thursday, Nov 26: 2h')).toBeInTheDocument();
    });

    it('saves what was typed when the field is left by clicking elsewhere', async () => {
        const recorded = await renderWeek(reading, []);

        await userEvent.click(await screen.findByLabelText('Thursday, Nov 26: not logged, click to log'));
        await userEvent.type(screen.getByRole('textbox', { name: 'Reading for November 26, 2026 hours' }), '2');
        await userEvent.click(document.body);

        await waitFor(() => expect(recorded).toEqual([expect.objectContaining({ date: '2026-11-26', value: 120 })]));
    });
});
