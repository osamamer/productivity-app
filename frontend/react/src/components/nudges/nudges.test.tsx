import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, type HttpHandler } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeTask } from '../../test/fakeBackend';
import { renderPage } from '../../test/renderPage';
import { API } from '../../test/server';
import type { Task } from '../../types/Task';
import type { NudgeState } from '../../types/Nudge';

const TODAY = '2026-11-26';
// Home and the watcher load several things first, which is slow on a busy machine.
const LOADED = { timeout: 10_000 };

afterEach(() => vi.useRealTimers());

/** Home with the watcher beside it, as in the app, against a server that records nudges. */
async function renderNudges(time: string, initial: Partial<NudgeState>, tasks: Task[], extra: HttpHandler[] = []) {
    const state: NudgeState = {
        date: TODAY, morning: null, recent: [], postponedTasks: [],
        preference: { enabled: true, dailyLimit: 3, forMe: true, drift: true, path: false, postponed: true },
        ...initial,
    };
    const backend = await renderPage(async () => {
        const [{ HomePage }, { NudgeWatcher }] = await Promise.all([import('../../pages/HomePage'), import('./NudgeWatcher')]);
        return <><HomePage /><NudgeWatcher focusRunning={false} /></>;
    }, {
        now: `${TODAY}T${time}:00`, path: '/home', tasks,
        handlers: [
            ...extra,
            http.get(`${API}/api/v1/nudges/:date`, () => HttpResponse.json(state)),
            http.put(`${API}/api/v1/nudges/:date/morning`, async ({ request }) => {
                state.morning = await request.json() as NudgeState['morning'];
                return HttpResponse.json(state);
            }),
            http.post(`${API}/api/v1/nudges/:date`, async ({ request }) => {
                const nudge = await request.json() as Pick<NudgeState['recent'][number], 'kind' | 'subject'>;
                state.recent = [...state.recent, { ...nudge, date: TODAY, response: null, createdAt: new Date().toISOString() }];
                return HttpResponse.json(state);
            }),
            http.put(`${API}/api/v1/nudges/:date/:kind/response`, async ({ params, request }) => {
                const { response } = await request.json() as { response: string };
                state.recent = state.recent.map(nudge => nudge.kind === params.kind ? { ...nudge, response } : nudge);
                return HttpResponse.json(state);
            }),
        ],
    });
    return { state, backend };
}

describe('Nudges', () => {
    it('asks in the morning what is just for you, and can add something new', async () => {
        const user = userEvent.setup();
        const { state, backend } = await renderNudges('09:30', {}, []);

        await user.click(await screen.findByRole('button', { name: 'Pick' }, LOADED));
        expect(screen.getByText('Write something first')).toBeInTheDocument();
        await user.type(screen.getByLabelText('Or something else'), 'Play guitar{Enter}');

        expect(await screen.findByText('Just for you today: Play guitar', {}, LOADED)).toBeInTheDocument();
        expect(state.morning?.taskId).toBe(backend.tasks.find(task => task.name === 'Play guitar')?.taskId);
    });

    it('speaks up in the afternoon and takes "not today" for an answer', async () => {
        const user = userEvent.setup();
        const task = makeTask({ name: 'Play guitar', scheduledPerformDateTime: `${TODAY}T00:00:00` });
        const { state } = await renderNudges('15:10', { morning: { taskId: task.taskId } }, [task]);

        expect(await screen.findByText('“Play guitar” is still waiting', {}, LOADED)).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Not today' }));

        await waitFor(() => expect(screen.queryByText('“Play guitar” is still waiting')).not.toBeInTheDocument(), LOADED);
        expect(state.recent).toMatchObject([{ kind: 'FOR_ME', response: 'SKIPPED' }]);
    });

    it('starts a focus session on the task from the afternoon nudge', async () => {
        const user = userEvent.setup();
        const started: { taskId: string }[] = [];
        const task = makeTask({ name: 'Play guitar', scheduledPerformDateTime: `${TODAY}T00:00:00` });
        const { state } = await renderNudges('15:10', { morning: { taskId: task.taskId } }, [task], [
            http.post(`${API}/api/v1/pomodoro/start`, async ({ request }) => {
                started.push(await request.json() as { taskId: string });
                return new HttpResponse(null, { status: 204 });
            }),
        ]);

        await user.click(await screen.findByRole('button', { name: 'Start focus' }, LOADED));

        await waitFor(() => expect(started).toMatchObject([{ taskId: task.taskId }]));
        await waitFor(() => expect(state.recent).toMatchObject([{ kind: 'FOR_ME', response: 'STARTED' }]));
    });

    it('closes at once with the close button and stays closed when saving that fails', async () => {
        const user = userEvent.setup();
        const task = makeTask({ name: 'Play guitar', scheduledPerformDateTime: `${TODAY}T00:00:00` });
        await renderNudges('15:10', { morning: { taskId: task.taskId } }, [task], [
            http.put(`${API}/api/v1/nudges/:date/:kind/response`, () => new HttpResponse(null, { status: 500 })),
        ]);

        await screen.findByText('“Play guitar” is still waiting', {}, LOADED);
        await user.click(screen.getByRole('button', { name: 'Close' }));
        expect(screen.queryByRole('button', { name: 'Not today' })).not.toBeInTheDocument();
    });

    it('helps shrink a task that keeps moving', async () => {
        const user = userEvent.setup();
        const task = makeTask({ name: 'Tax papers', scheduledPerformDateTime: `${TODAY}T00:00:00` });
        const { state, backend } = await renderNudges('11:00', {
            morning: { taskId: null }, postponedTasks: [{ taskId: task.taskId, name: task.name, times: 4 }],
        }, [task]);

        await user.click(await screen.findByRole('button', { name: 'Make it smaller' }, LOADED));
        const field = screen.getByLabelText('A step that takes five minutes');
        await user.clear(field);
        await user.type(field, 'Find the tax folder{Enter}');

        await waitFor(() => expect(state.recent[0].response).toBe('SHRUNK'), LOADED);
        expect(backend.tasks[0].name).toBe('Find the tax folder');
    });
});
