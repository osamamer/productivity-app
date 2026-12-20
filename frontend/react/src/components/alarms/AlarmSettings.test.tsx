import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it } from 'vitest';
import { renderPage } from '../../test/renderPage';
import { API } from '../../test/server';

it('uses the account delay only when escalation is enabled and keeps the scope local', async () => {
    const user = userEvent.setup();
    const base = `${API}/api/v1/alarms`;
    let saved: unknown;
    await renderPage(async () => {
        const { AlarmSettings } = await import('./AlarmSettings');
        return <AlarmSettings target="tasks/t1" repeating />;
    }, {
        handlers: [
            http.get(API + '/api/v1/tasks/main', () => HttpResponse.json([])),
            http.get(base + '/preferences', () => HttpResponse.json({
                escalateAfterMinutes: 12,
                defaults: { sound: 'CHIME', volume: 80, riseSeconds: 30, vibrate: true, snoozeMinutes: 9, maxSnoozes: 3, challenge: 'NONE' },
            })),
            http.get(base + '/tasks/t1', () => HttpResponse.json({
                kind: 'NOTIFICATION', escalateAfterMinutes: null, options: null,
            })),
            http.put(base + '/tasks/t1', async ({ request }) => {
                saved = await request.json();
                return new HttpResponse(null, { status: 204 });
            }),
        ],
    });
    await user.click(await screen.findByRole('button', { name: 'Reminder delivery' }));
    await user.click(await screen.findByRole('checkbox', { name: 'Ring if unopened' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(saved).toMatchObject({
        kind: 'NOTIFICATION', escalateAfterMinutes: 12, scope: 'OCCURRENCE',
    }));
});
