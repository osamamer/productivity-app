import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, expect, it, vi } from 'vitest';
import { renderPage } from '../../test/renderPage';
import { API } from '../../test/server';
import type { EveningPreference } from '../../types/Evening';

afterEach(() => vi.useRealTimers());

it('is off at first and shows the evening times once turned on', async () => {
    const user = userEvent.setup();
    let saved: EveningPreference | null = null;
    await renderPage(async () => {
        const { EveningSection } = await import('./EveningSection');
        return <EveningSection />;
    }, {
        handlers: [http.put(`${API}/api/v1/evenings/preference`, async ({ request }) => {
            saved = await request.json() as EveningPreference;
            return HttpResponse.json(saved);
        })],
    });

    const toggle = await screen.findByRole('checkbox', { name: 'Protect my evening' });
    await waitFor(() => expect(toggle).toBeEnabled());
    expect(toggle).not.toBeChecked();
    await user.click(toggle);

    expect(await screen.findByRole('button', { name: 'Save evening times' })).toBeInTheDocument();
    expect(saved).toMatchObject({ enabled: true, startsAt: '20:30', bedtime: '00:00' });
});
