import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeEvent, makeTask } from '../../test/fakeBackend';
import { renderPage } from '../../test/renderPage';
import { API } from '../../test/server';
import type { CalendarEvent } from '../../types/CalendarEvent';
import { EMPTY_EVENING, type EveningEntry } from '../../types/Evening';

const TODAY = '2026-11-26';
// The question opens by itself only after the evening and the calendar have loaded, which takes
// longer than Testing Library's default second on a busy machine.
const OPENS_BY_ITSELF = { timeout: 10_000 };

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.useRealTimers());

/** Home with the day-end question beside it, as in the app, and an evening from 20:30 to midnight. */
async function renderEvening(time: string, { evening = null, previous = null, events = [] }: {
    evening?: EveningEntry | null;
    previous?: EveningEntry | null;
    events?: CalendarEvent[];
} = {}) {
    const saved: Record<string, EveningEntry> = {};
    const state = () => ({
        date: TODAY,
        preference: { enabled: true, startsAt: '20:30:00', bedtime: '00:00:00', timeZone: 'UTC' },
        evening: saved[TODAY] ?? evening,
        previous: saved['2026-11-25'] ?? previous,
    });
    const backend = await renderPage(async () => {
        const [{ HomePage }, { EveningCheck }, { PlannedSnackbar }] = await Promise.all([
            import('../../pages/HomePage'), import('./EveningCheck'), import('../planning/PlannedSnackbar'),
        ]);
        return <><HomePage /><EveningCheck focusRunning={false} /><PlannedSnackbar /></>;
    }, {
        now: `${TODAY}T${time}:00`,
        path: '/home',
        tasks: [makeTask({ name: 'Write report', scheduledPerformDateTime: `${TODAY}T09:00:00` })],
        events,
        handlers: [
            http.get(`${API}/api/v1/evenings/:date`, () => HttpResponse.json(state())),
            http.put(`${API}/api/v1/evenings/:date`, async ({ params, request }) => {
                saved[String(params.date)] = await request.json() as EveningEntry;
                return HttpResponse.json(state());
            }),
        ],
    });
    return { saved, backend };
}

describe('Evening', () => {
    it('asks how the day was before the evening and parks what is on your mind', async () => {
        const user = userEvent.setup();
        const { saved } = await renderEvening('20:05');

        await user.click(await screen.findByRole('button', { name: 'Stressful' }, OPENS_BY_ITSELF));
        await user.type(screen.getByLabelText('What’s still on your mind?'), 'Call the bank{Enter}');

        await waitFor(() => expect(saved[TODAY]).toMatchObject({ answer: 'STRESSFUL', parkedNote: 'Call the bank' }));
        await waitFor(() => expect(screen.queryByText('How was today?')).not.toBeInTheDocument());
    });

    it('needs the one thing before planning it, then makes it a task for tomorrow at the default task time', async () => {
        const user = userEvent.setup();
        const { saved, backend } = await renderEvening('20:05');
        await user.click(await screen.findByRole('button', { name: 'Didn’t get to what I wanted' }, OPENS_BY_ITSELF));

        await user.click(screen.getByRole('button', { name: 'Plan it for tomorrow' }));
        expect(screen.getByText('Write the one thing first')).toBeInTheDocument();

        await user.type(screen.getByLabelText('What’s the one thing?'), 'Guitar');
        await user.click(screen.getByRole('button', { name: 'Plan it for tomorrow' }));

        await waitFor(() => expect(saved[TODAY]).toMatchObject({ oneThing: 'Guitar', oneThingPlan: 'TOMORROW' }));
        expect(backend.tasks.find(task => task.name === 'Guitar')?.scheduledPerformDateTime).toBe('2026-11-27T10:00:00');
        expect(await screen.findByText('“Guitar” is planned for tomorrow at 10:00.')).toBeInTheDocument();
    });

    it('puts tasks away in the evening and brings them back on request', async () => {
        const user = userEvent.setup();
        await renderEvening('21:00');

        await screen.findByText('This time is yours');
        expect(screen.queryByText('Write report')).not.toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Show my tasks' }));
        expect(await screen.findByText('Write report')).toBeInTheDocument();
    });

    it('offers a soft landing before bedtime', async () => {
        const user = userEvent.setup();
        const { saved } = await renderEvening('23:15');

        await screen.findByText('You’ve had 2 h 45 min to yourself');
        await user.click(screen.getByRole('button', { name: 'A little longer' }));

        expect(await screen.findByText('Enjoy it')).toBeInTheDocument();
        expect(saved[TODAY].landing).toBe('LONGER');
    });

    it('lets an answer be changed before the evening starts and keeps the parked note', async () => {
        const user = userEvent.setup();
        const { saved } = await renderEvening('20:10', {
            evening: { ...EMPTY_EVENING, answer: 'STRESSFUL', parkedNote: 'Call the bank', unwind: 'Music' },
        });

        await user.click(await screen.findByRole('button', { name: 'Change my answer' }));
        await user.click(await screen.findByRole('button', { name: 'Good' }));

        expect(await screen.findByText('You closed the day: good.')).toBeInTheDocument();
        expect(saved[TODAY]).toMatchObject({ answer: 'GOOD', parkedNote: 'Call the bank', unwind: null });
    });

    it('lets an answer be changed during the evening, saying what stays planned', async () => {
        const user = userEvent.setup();
        const { saved } = await renderEvening('21:00', {
            evening: { ...EMPTY_EVENING, answer: 'MISSED', oneThing: 'Guitar', oneThingPlan: 'TOMORROW' },
        });

        await user.click(await screen.findByRole('button', { name: 'Change my answer' }));
        expect(await screen.findByText('“Guitar” stays planned for tomorrow, whatever you pick.')).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'I’m out tonight' }));

        expect(await screen.findByText('Out tonight')).toBeInTheDocument();
        expect(saved[TODAY].answer).toBe('OUT');
    });

    it('turns "out tonight" on by itself when the calendar runs past bedtime', async () => {
        const { saved } = await renderEvening('20:05', {
            events: [makeEvent({ title: 'Dinner', startTime: `${TODAY}T21:00:00`, endTime: '2026-11-27T00:45:00' })],
        });

        await waitFor(() => expect(saved[TODAY]?.answer).toBe('OUT'));
        expect(screen.queryByText('How was today?')).not.toBeInTheDocument();
    });

    it('brings back the parked note and eases the morning after a late night', async () => {
        const user = userEvent.setup();
        const { saved, backend } = await renderEvening('08:00', {
            previous: { ...EMPTY_EVENING, answer: 'STRESSFUL', parkedNote: 'Call the bank', landing: 'LONGER' },
        });

        await user.click(await screen.findByRole('button', { name: 'Move 1 early task 2 hours later' }));
        await waitFor(() => expect(backend.tasks[0].scheduledPerformDateTime).toBe(`${TODAY}T11:00:00`));
        await user.click(screen.getByRole('button', { name: 'Done' }));

        await waitFor(() => expect(saved['2026-11-25'].followedUp).toBe(true));
        expect(screen.queryByText(/You parked/)).not.toBeInTheDocument();
    });
});
