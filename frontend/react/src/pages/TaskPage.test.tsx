import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { makeTask } from '../test/fakeBackend';
import { renderPage } from '../test/renderPage';
import type { Task } from '../types/Task';
import { API } from '../test/server';

const TODAY = '2026-11-26';

afterEach(() => vi.useRealTimers());

const renderTasks = (tasks: Task[]) => renderPage(async () => {
    const { default: TaskPage } = await import('./TaskPage');
    return <TaskPage />;
}, { tasks, path: '/tasks' });

describe('Tasks page subtasks', () => {
    it('keeps the new subtask where it was added when the server stamps it with an earlier time', async () => {
        const user = userEvent.setup();
        const parent = makeTask({ name: 'Bravo', scheduledPerformDateTime: `${TODAY}T10:00:00` });
        const first = makeTask({ name: 'Sub one', parentId: parent.taskId, creationDateTime: '2026-11-26T09:00:00Z' });
        const second = makeTask({ name: 'Sub two', parentId: parent.taskId, creationDateTime: '2026-11-26T09:30:00Z' });
        // The browser clock and the server clock disagree: the server's timestamp for the new
        // subtask lands before the older ones, which a re-sort on the server's answer would show.
        const skewedCreate = http.post(`${API}/api/v1/tasks`, async ({ request }) => {
            const body = await request.json() as { name: string; parentId: string };
            return HttpResponse.json(makeTask({
                name: body.name, parentId: body.parentId, creationDateTime: '2026-11-26T08:00:00Z',
            }));
        });
        await renderPage(async () => {
            const { default: TaskPage } = await import('./TaskPage');
            return <TaskPage />;
        }, { tasks: [parent, first, second], path: '/tasks', handlers: [skewedCreate] });
        await screen.findByText('Bravo');
        await user.click(screen.getByText('Bravo'));
        await screen.findByLabelText('Edit subtask Sub two');

        const subtaskOrder = () => Array.from(document.querySelectorAll<HTMLInputElement>('[aria-label^="Edit subtask "]'))
            .map(input => input.value);
        const seen: string[][] = [];
        const observer = new MutationObserver(() => seen.push(subtaskOrder()));
        observer.observe(document.body, { childList: true, subtree: true, attributes: true });

        await user.type(screen.getByPlaceholderText('Add a subtask'), 'Sub three{Enter}');
        await screen.findByLabelText('Edit subtask Sub three');
        await act(async () => { await new Promise(resolve => setTimeout(resolve, 300)); });
        observer.disconnect();

        expect(subtaskOrder()).toEqual(['Sub one', 'Sub two', 'Sub three']);
        seen.filter(order => order.includes('Sub three'))
            .forEach(order => expect(order).toEqual(['Sub one', 'Sub two', 'Sub three']));
    });

    it('leaves the main task list alone while a subtask is added to one of its tasks', async () => {
        const user = userEvent.setup();
        const tasks = ['Alpha', 'Bravo', 'Charlie'].map((name, index) => makeTask({
            name, displayOrder: index, scheduledPerformDateTime: `${TODAY}T0${9 + index}:00:00`,
        }));
        const backend = await renderTasks(tasks);
        await screen.findByText('Bravo');
        const listOrder = () => Array.from(document.querySelectorAll('[data-task-id]'))
            .map(row => row.getAttribute('data-task-id'));
        const before = listOrder();
        const bravoRow = document.querySelector(`[data-task-id="${tasks[1].taskId}"]`);
        const pageRequests = () => backend.requests.filter(request => request === 'GET /api/v1/tasks/page').length;
        const requestsBefore = pageRequests();

        const seen: (string | null)[][] = [];
        const observer = new MutationObserver(() => seen.push(listOrder()));
        observer.observe(document.body, { childList: true, subtree: true });
        await user.click(screen.getByText('Bravo'));
        await user.type(await screen.findByPlaceholderText('Add a subtask'), 'Sub one{Enter}');
        await screen.findByLabelText('Edit subtask Sub one');
        await act(async () => { await new Promise(resolve => setTimeout(resolve, 300)); });
        observer.disconnect();

        expect(pageRequests()).toBe(requestsBefore);
        expect(document.querySelector(`[data-task-id="${tasks[1].taskId}"]`)).toBe(bravoRow);
        seen.forEach(order => expect(order).toEqual(before));
        expect(listOrder()).toEqual(before);
    });

    it('keeps the parent task highlighted after a subtask deletion is confirmed', async () => {
        const user = userEvent.setup();
        const parent = makeTask({ name: 'Bravo', scheduledPerformDateTime: `${TODAY}T10:00:00` });
        const sub = makeTask({ name: 'Sub one', parentId: parent.taskId });
        await renderTasks([parent, sub]);
        await screen.findByText('Bravo');
        await user.click(screen.getByText('Bravo'));
        const field = await screen.findByLabelText('Edit subtask Sub one');
        fireEvent.contextMenu(field);
        await user.click(await screen.findByText('Delete subtask'));
        await user.click(within(await screen.findByRole('presentation')).getByRole('button', { name: 'Delete' }));

        await waitFor(() => expect(screen.queryByText('Sub one')).not.toBeInTheDocument());
        expect(document.querySelector('[data-task-details="true"]')).not.toBeNull();
        expect(screen.getByLabelText('Close task details')).toBeInTheDocument();
    });
});
