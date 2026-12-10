import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderPage } from '../test/renderPage';
import { API } from '../test/server';

const LOADED = { timeout: 10_000 };

afterEach(() => vi.useRealTimers());

function statsHandlers(secret: boolean) {
    const stat = { id: 'mood', name: 'Mood', type: 'BOOLEAN', secret, displayOrder: 0, userId: 'u' };
    return [
        http.get(`${API}/api/v1/stats/definitions`, () => HttpResponse.json([stat])),
        http.post(`${API}/api/v1/stats/secret-access`, () => HttpResponse.json({
            accessToken: 'token', expiresAt: '2030-01-01T00:00:00Z',
        })),
        http.put(`${API}/api/v1/stats/definitions/mood/secret`, async ({ request }) => {
            stat.secret = (await request.json() as { secret: boolean }).secret;
            return HttpResponse.json(stat);
        }),
        http.get(`${API}/api/v1/stats/definitions/mood/insights`, () => HttpResponse.json({ correlations: [] })),
        http.get(`${API}/api/v1/stats/definitions/mood/summary`, () => HttpResponse.json(null)),
        http.get(`${API}/api/v1/stats/definitions/mood/scheduled-dates`, () => HttpResponse.json([])),
        http.get(`${API}/api/v1/stats/groups`, () => HttpResponse.json([])),
        http.get(`${API}/api/v1/stats/entries`, () => HttpResponse.json([])),
    ];
}

async function renderStats(secret: boolean) {
    await renderPage(async () => {
        const { StatsPage } = await import('./StatsPage');
        return <StatsPage />;
    }, { path: '/stats', handlers: statsHandlers(secret) });
}

const row = async () => (await screen.findAllByText('Mood', {}, LOADED))[0];

describe('Stats page privacy', () => {
    it('says when a stat is made secret', async () => {
        const user = userEvent.setup();
        await renderStats(false);

        await user.pointer({ keys: '[MouseRight]', target: await row() });
        await user.click(await screen.findByRole('menuitem', { name: 'Make secret' }));

        expect(await screen.findByText('“Mood” is now secret.', {}, LOADED)).toBeInTheDocument();
    });

    it('says when secret protection is removed, and drops the lock', async () => {
        const user = userEvent.setup();
        await renderStats(true);
        await user.click(await screen.findByLabelText('Show secret stats', {}, LOADED));
        await user.type(await screen.findByLabelText(/password/i), 'secret');
        await user.click(screen.getByRole('button', { name: 'Show stats' }));
        await screen.findAllByTitle('Secret statistic', {}, LOADED);

        await user.pointer({ keys: '[MouseRight]', target: await row() });
        await user.click(await screen.findByRole('menuitem', { name: 'Remove secret protection' }));

        expect(await screen.findByText('Secret protection removed from “Mood”.', {}, LOADED)).toBeInTheDocument();
        expect(screen.queryByTitle('Secret statistic')).not.toBeInTheDocument();
    });
});

describe('Stats page groups', () => {
    it('takes a stat out of its group when it is dropped on the strip under the list', async () => {
        const user = userEvent.setup();
        let saved: string[] | undefined;
        const group = { groupId: 'health', name: 'Health', displayOrder: 0, statDefinitionIds: ['mood'] };
        const groupHandlers = [
            http.get(`${API}/api/v1/stats/groups`, () => HttpResponse.json([group])),
            http.put(`${API}/api/v1/stats/groups/health/definitions`, async ({ request }) => {
                saved = (await request.json() as { statDefinitionIds: string[] }).statDefinitionIds;
                return HttpResponse.json({ ...group, statDefinitionIds: saved });
            }),
        ];
        await renderPage(async () => {
            const { StatsPage } = await import('./StatsPage');
            return <StatsPage />;
        }, { path: '/stats', handlers: [...groupHandlers, ...statsHandlers(false)] });
        const dataTransfer = { setData: () => {} };

        await user.click(await screen.findByText('Health', {}, LOADED));
        await vi.waitFor(() => expect(document.querySelector('[data-stat-id="mood"]')).not.toBeNull(), LOADED);
        fireEvent.dragStart(document.querySelector('[data-stat-id="mood"]')!, { dataTransfer });
        const strip = await screen.findByText('Drop here to take it out of its group');
        fireEvent.drop(strip, { dataTransfer });

        await vi.waitFor(() => expect(saved).toEqual([]), LOADED);
        expect(screen.getByText('No stats in this group yet')).toBeInTheDocument();
    });
});
