import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { renderPage } from '../../test/renderPage';
import { API } from '../../test/server';
import type { StatDefinition, StatLinkedSeries, StatLinkedTasks } from '../../types/Stats';

const DEFINITION = { id: 'gym', name: 'Gym', type: 'BOOLEAN', recurringTaskSeriesId: 'weekly' } as StatDefinition;

function series(overrides: Partial<StatLinkedSeries>): StatLinkedSeries {
    return {
        seriesId: 'weekly', name: 'Gym', reason: 'REPEATING_TASK', statsOwnRepeatingTask: true, active: true,
        recurrenceFrequency: 'CUSTOM', recurrenceInterval: 1, recurrenceUnit: 'WEEKS',
        recurrenceDaysOfWeek: ['MONDAY', 'THURSDAY'], nextAt: '2026-11-30T07:00:00', upcomingCount: 8,
        completedCount: 2, ...overrides,
    };
}

async function renderConnectedTasks(linked: StatLinkedTasks, onStop = vi.fn()) {
    await renderPage(async () => {
        const { StatConnectedTasks } = await import('./StatConnectedTasks');
        return <StatConnectedTasks definition={DEFINITION} onChanged={() => undefined} />;
    }, {
        handlers: [
            http.get(`${API}/api/v1/stats/definitions/gym/linked-tasks`, () => HttpResponse.json(linked)),
            http.delete(`${API}/api/v1/task-series/:seriesId`, ({ params }) => {
                onStop(params.seriesId);
                return new HttpResponse(null, { status: 204 });
            }),
        ],
    });
}

describe('StatConnectedTasks', () => {
    it("shows the stat's repeating task with its days and what is next", async () => {
        await renderConnectedTasks({ series: [series({})], tasks: [], lookalikeSeries: [] });

        expect(await screen.findByText(/Every week on Mon, Thu/)).toBeInTheDocument();
        expect(screen.getByText(/This stat's repeating task/)).toBeInTheDocument();
        expect(screen.getByText(/Next Mon 30 Nov, 07:00 · 8 upcoming · 2 done/)).toBeInTheDocument();
    });

    it('shows an old same-name daily task that no longer counts, and stops it after a second click', async () => {
        const onStop = vi.fn();
        await renderConnectedTasks({
            series: [series({})],
            tasks: [],
            lookalikeSeries: [series({
                seriesId: 'old-daily', reason: null, statsOwnRepeatingTask: false,
                recurrenceFrequency: 'DAILY', recurrenceDaysOfWeek: [],
            })],
        }, onStop);

        expect(await screen.findByText(/Every day · Same name, but does not count/)).toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: 'Stop repeating' }));
        expect(onStop).not.toHaveBeenCalled();
        await userEvent.click(screen.getByRole('button', { name: 'Stop repeating? Click again' }));

        await vi.waitFor(() => expect(onStop).toHaveBeenCalledWith('old-daily'));
    });

    it('warns when two repeating tasks count for the same stat', async () => {
        await renderConnectedTasks({
            series: [series({}), series({ seriesId: 'other', reason: 'PLANNED', statsOwnRepeatingTask: false })],
            tasks: [],
            lookalikeSeries: [],
        });

        expect(await screen.findByText(/More than one repeating task counts for this stat/)).toBeInTheDocument();
    });
});
