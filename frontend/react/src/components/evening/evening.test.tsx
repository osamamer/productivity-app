import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse, type HttpHandler } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeEvent, makeTask } from '../../test/fakeBackend';
import { renderPage } from '../../test/renderPage';
import { API, server } from '../../test/server';
import type { CalendarEvent } from '../../types/CalendarEvent';
import { EMPTY_EVENING, type EveningEntry } from '../../types/Evening';

const TODAY = '2026-11-26';
// The question opens by itself only after the evening and the calendar have loaded, which takes
// longer than Testing Library's default second on a busy machine.
const OPENS_BY_ITSELF = { timeout: 10_000 };

beforeEach(() => window.localStorage.clear());

/** As if Leisure or Labor had already been picked on this evening's welcome. */
function chooseForTheEvening(mode: 'leisure' | 'labor') {
    window.localStorage.setItem('claritard:evening-home', JSON.stringify({ date: TODAY, mode, landingSeen: false }));
}
afterEach(() => vi.useRealTimers());

/** Home with the day-end question beside it, as in the app, and an evening from 20:30 to midnight. */
async function renderEvening(time: string, { evening = null, previous = null, events = [], handlers = [] }: {
    handlers?: HttpHandler[];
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
            ...handlers,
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

    it('starts a focus session on a new task for the one thing, not an activity timer', async () => {
        const user = userEvent.setup();
        const focusStarts: { taskId: string }[] = [];
        let activityTimerStarts = 0;
        const { saved, backend } = await renderEvening('20:05', { handlers: [
            http.post(`${API}/api/v1/pomodoro/start`, async ({ request }) => {
                focusStarts.push(await request.json() as { taskId: string });
                return new HttpResponse(null, { status: 204 });
            }),
            http.post(`${API}/api/v1/activity-sessions`, () => { activityTimerStarts += 1; return new HttpResponse(null, { status: 500 }); }),
        ] });
        await user.click(await screen.findByRole('button', { name: 'Didn’t get to what I wanted' }, OPENS_BY_ITSELF));

        await user.type(screen.getByLabelText('What’s the one thing?'), 'Guitar');
        await user.click(screen.getByRole('button', { name: 'Start focus now' }));

        await waitFor(() => expect(focusStarts).toHaveLength(1));
        const created = backend.tasks.find(task => task.name === 'Guitar');
        expect(created).toBeDefined();
        expect(focusStarts[0].taskId).toBe(created?.taskId);
        await waitFor(() => expect(saved[TODAY]).toMatchObject({ oneThing: 'Guitar', oneThingPlan: 'NOW' }));
        expect(activityTimerStarts).toBe(0);
    });

    it('starts focus on an existing task picked as the one thing without creating another', async () => {
        const user = userEvent.setup();
        const focusStarts: { taskId: string }[] = [];
        const { backend } = await renderEvening('20:05', { handlers: [
            http.post(`${API}/api/v1/pomodoro/start`, async ({ request }) => {
                focusStarts.push(await request.json() as { taskId: string });
                return new HttpResponse(null, { status: 204 });
            }),
        ] });
        await user.click(await screen.findByRole('button', { name: 'Didn’t get to what I wanted' }, OPENS_BY_ITSELF));

        await user.type(screen.getByLabelText('What’s the one thing?'), 'Write report');
        await user.click(screen.getByRole('button', { name: 'Start focus now' }));

        await waitFor(() => expect(focusStarts).toHaveLength(1));
        expect(backend.tasks.filter(task => task.name === 'Write report')).toHaveLength(1);
        expect(focusStarts[0].taskId).toBe(backend.tasks.find(task => task.name === 'Write report')?.taskId);
    });

    it('asks once, when the evening starts, whether to go to leisure or labor, and keeps the choice', async () => {
        const user = userEvent.setup();
        await renderEvening('21:00');

        await screen.findByText('This time is yours');
        expect(screen.queryByText('Write report')).not.toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Labor' }));
        expect(await screen.findByText('Write report')).toBeInTheDocument();
        expect(screen.queryByText('This time is yours')).not.toBeInTheDocument();
        expect(JSON.parse(window.localStorage.getItem('claritard:evening-home') ?? '{}')).toMatchObject({ date: TODAY, mode: 'labor' });
    });

    it('opens on the side picked earlier in the evening, without asking again', async () => {
        chooseForTheEvening('leisure');
        await renderEvening('21:30');

        expect(await screen.findByLabelText('Add an activity')).toBeInTheDocument();
        expect(screen.queryByText('This time is yours')).not.toBeInTheDocument();
        expect(screen.queryByText('Write report')).not.toBeInTheDocument();
    });

    it('asks once about bedtime, then goes back to the side picked', async () => {
        const user = userEvent.setup();
        chooseForTheEvening('labor');
        const { saved } = await renderEvening('23:15');

        await screen.findByText('You’ve had 2 h 45 min to yourself');
        await user.click(screen.getByRole('button', { name: 'A little longer' }));

        expect(await screen.findByText('Write report')).toBeInTheDocument();
        await waitFor(() => expect(saved[TODAY].landing).toBe('LONGER'));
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
        chooseForTheEvening('labor');
        const { saved } = await renderEvening('21:00', {
            evening: { ...EMPTY_EVENING, answer: 'MISSED', oneThing: 'Guitar', oneThingPlan: 'TOMORROW' },
        });

        await user.click(await screen.findByRole('button', { name: 'Change my answer' }));
        expect(await screen.findByText('“Guitar” stays planned for tomorrow, whatever you pick.')).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'I’m out tonight' }));

        expect(await screen.findByText('You’re out tonight, so the evening stays quiet.')).toBeInTheDocument();
        await waitFor(() => expect(saved[TODAY].answer).toBe('OUT'));
    });

    it('closes the question at once and brings it back if the answer could not be saved', async () => {
        const user = userEvent.setup();
        await renderEvening('20:05');
        // A slow server that then fails: the question must not wait for it.
        server.use(http.put(`${API}/api/v1/evenings/:date`, async () => {
            await delay(2000);
            return new HttpResponse(null, { status: 500 });
        }));

        await user.click(await screen.findByRole('button', { name: 'Good' }, OPENS_BY_ITSELF));
        await waitFor(() => expect(screen.queryByRole('button', { name: 'Good' })).not.toBeInTheDocument(), { timeout: 1500 });

        expect(await screen.findByText('Could not save this right now. Try again.', {}, { timeout: 5000 })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Good' })).toBeInTheDocument();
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
