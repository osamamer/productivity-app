import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeEvent, makeTask } from '../test/fakeBackend';
import { renderHome } from '../test/renderHome';
import { API, server } from '../test/server';

const TODAY = '2026-11-26';

afterEach(() => vi.useRealTimers());

function todayTask(name: string, overrides = {}) {
    return makeTask({ name, scheduledPerformDateTime: `${TODAY}T09:00:00`, ...overrides });
}

describe('Home (labor)', () => {
    it("lists today's open tasks and leaves other days off the list", async () => {
        await renderHome({
            tasks: [
                todayTask('Write report'),
                makeTask({ name: 'Next week', scheduledPerformDateTime: '2026-12-03T09:00:00' }),
            ],
        });

        expect(await screen.findByText('Write report')).toBeInTheDocument();
        expect(screen.queryByText('Next week')).not.toBeInTheDocument();
    });

    it('keeps unfinished tasks from earlier days behind a "View older tasks" toggle', async () => {
        const user = userEvent.setup();
        await renderHome({
            tasks: [
                todayTask('Write report'),
                makeTask({ name: 'Old chore', scheduledPerformDateTime: '2026-11-20T09:00:00' }),
            ],
        });

        await screen.findByText('Write report');
        expect(screen.queryByText('Old chore')).not.toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'View older tasks (1)' }));

        expect(await screen.findByText('Old chore')).toBeInTheDocument();
    });

    it('adds a task typed into the input for today', async () => {
        const user = userEvent.setup();
        const backend = await renderHome({ tasks: [todayTask('Write report')] });
        await screen.findByText('Write report');

        await user.type(screen.getByPlaceholderText('Add a task...'), 'Call the plumber{Enter}');

        expect(await screen.findByText('Call the plumber')).toBeInTheDocument();
        await waitFor(() => expect(backend.tasks.map(task => task.name)).toContain('Call the plumber'));
        const created = backend.tasks.find(task => task.name === 'Call the plumber');
        expect(created?.scheduledPerformDateTime?.slice(0, 10)).toBe(TODAY);
    });

    it('completes a task from its checkbox and offers to undo it', async () => {
        const user = userEvent.setup();
        const backend = await renderHome({ tasks: [todayTask('Write report'), todayTask('Stretch')] });

        await user.click(await screen.findByRole('checkbox', { name: 'Complete task Write report' }));

        await waitFor(() => expect(backend.tasks.find(task => task.name === 'Write report')?.completed).toBe(true));
        const feedback = await screen.findByRole('alert');
        expect(feedback).toHaveTextContent('Task completed');

        await user.click(within(feedback).getByRole('button', { name: 'Undo' }));

        await waitFor(() => expect(backend.tasks.find(task => task.name === 'Write report')?.completed).toBe(false));
    });

    it('marks a task done at once, and only then hides it when done tasks are hidden', async () => {
        const user = userEvent.setup();
        await renderHome({ tasks: [todayTask('Write report'), todayTask('Call mum')] });
        const checkbox = await screen.findByRole('checkbox', { name: 'Complete task Write report' });
        const { updateRuntimeUserPreferences } = await import('../services/userPreferenceStore');
        updateRuntimeUserPreferences({ showCompletedHomeTasks: false, excludeTodayCompletedTasks: true });
        server.use(http.patch(`${API}/api/v1/tasks/:taskId`, () => new Promise<never>(() => undefined)));

        await user.click(checkbox);

        expect(screen.getByText('Write report')).toHaveAttribute('data-struck', 'true');
        expect(checkbox).toBeChecked();
        await waitFor(() => expect(screen.queryByText('Write report')).not.toBeInTheDocument(), { timeout: 2000 });
        expect(screen.getByText('Call mum')).toBeInTheDocument();
    });

    it('asks before deleting a task, then deletes it and can restore it', async () => {
        const user = userEvent.setup();
        const backend = await renderHome({ tasks: [todayTask('Write report'), todayTask('Stretch')] });

        await user.click(await screen.findByRole('button', { name: 'Delete task Write report' }));
        expect(screen.getByText('Delete “Write report” and its subtasks?')).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Delete' }));

        await waitFor(() => expect(screen.queryByText('Write report')).not.toBeInTheDocument());
        expect(backend.tasks.map(task => task.name)).toEqual(['Stretch']);
        const feedback = await screen.findByRole('alert');
        expect(feedback).toHaveTextContent('Task deleted');
        expect(feedback).toHaveClass('MuiAlert-colorError');

        await user.click(within(feedback).getByRole('button', { name: 'Undo' }));

        expect(await screen.findByText('Write report')).toBeInTheDocument();
        expect(backend.tasks.map(task => task.name).sort()).toEqual(['Stretch', 'Write report']);
    });

    it('cancelling the delete prompt keeps the task', async () => {
        const user = userEvent.setup();
        const backend = await renderHome({ tasks: [todayTask('Write report')] });

        await user.click(await screen.findByRole('button', { name: 'Delete task Write report' }));
        await user.click(screen.getByRole('button', { name: 'Cancel' }));

        expect(screen.getByText('Write report')).toBeInTheDocument();
        expect(backend.requests.some(request => request.startsWith('DELETE'))).toBe(false);
    });

    it('puts a failed delete back and says so', async () => {
        const user = userEvent.setup();
        await renderHome({ tasks: [todayTask('Write report'), todayTask('Stretch')] });
        server.use(http.delete(`${API}/api/v1/tasks/:taskId`, () => new HttpResponse(null, { status: 500 })));

        await user.click(await screen.findByRole('button', { name: 'Delete task Write report' }));
        await user.click(screen.getByRole('button', { name: 'Delete' }));

        expect(await screen.findByText('Could not delete the selected task data')).toBeInTheDocument();
        expect(screen.getByText('Write report')).toBeInTheDocument();
    });

    it('shows grouped tasks under their group name', async () => {
        const first = todayTask('Brush teeth');
        const second = todayTask('Make bed');
        await renderHome({
            tasks: [first, second, todayTask('Write report')],
            groups: [{ groupId: 'group-1', name: 'Morning routine', taskIds: [first.taskId, second.taskId], displayOrder: 0 }],
        });

        expect(await screen.findByText('Morning routine')).toBeInTheDocument();
        expect(screen.getByText('Write report')).toBeInTheDocument();
    });

    it("lists today's calendar events and leaves other days' off", async () => {
        await renderHome({
            events: [
                makeEvent({ title: 'Dentist', startDate: TODAY, endDate: TODAY, startTime: `${TODAY}T14:00:00`, endTime: `${TODAY}T15:00:00` }),
                makeEvent({ title: 'Conference', startDate: '2026-12-02', endDate: '2026-12-02', startTime: '2026-12-02T09:00:00', endTime: '2026-12-02T17:00:00' }),
            ],
        });

        expect(await screen.findByText('Dentist')).toBeInTheDocument();
        expect(screen.queryByText('Conference')).not.toBeInTheDocument();
    });

    it("keeps the task list working when an event can't be read", async () => {
        await renderHome({
            tasks: [todayTask('Write report')],
            events: [makeEvent({ title: 'Broken', startDate: TODAY, endDate: TODAY, startTime: 'not a time', endTime: 'not a time' })],
        });

        expect(await screen.findByText('Write report')).toBeInTheDocument();
        expect(await screen.findByText("Today's events could not be shown.")).toBeInTheDocument();
    });

    it('offers a retry when task groups fail to load, and shows them once they do', async () => {
        const user = userEvent.setup();
        let failGroups = true;
        await renderHome({
            tasks: [todayTask('Write report')],
            handlers: [http.get(`${API}/api/v1/task-groups`, () => (failGroups
                ? new HttpResponse(null, { status: 500 })
                : HttpResponse.json([])))],
        });

        const alert = await screen.findByRole('alert', {}, { timeout: 8000 });
        expect(alert).toHaveTextContent('Could not load task groups.');
        failGroups = false;
        await user.click(within(alert).getByRole('button', { name: 'Retry' }));

        expect(await screen.findByText('Write report')).toBeInTheDocument();
        expect(screen.queryByText('Could not load task groups.')).not.toBeInTheDocument();
    }, 15000);
});

function taskNamesInOrder(names: string[]) {
    return names
        .map(name => ({ name, element: screen.getByText(name) }))
        .sort((first, second) => (
            first.element.compareDocumentPosition(second.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
        ))
        .map(({ name }) => name);
}

function dragAbove(name: string, targetName: string) {
    const row = (taskName: string) => screen.getByText(taskName).closest<HTMLElement>('[data-task-id]')!;
    const target = row(targetName);
    target.getBoundingClientRect = () => new DOMRect(0, 100, 400, 50);
    const dataTransfer = { setData: () => {}, getData: () => '', setDragImage: () => {} };
    fireEvent.dragStart(row(name), { dataTransfer });
    // jsdom has no DragEvent, so the pointer position cannot be passed; 0 is above the target.
    fireEvent.dragOver(target, { dataTransfer });
    const drop = new MouseEvent('drop', { bubbles: true, cancelable: true, clientY: 101 });
    Object.assign(drop, { dataTransfer });
    fireEvent(target, drop);
    fireEvent.dragEnd(row(name), { dataTransfer });
}

describe('Home task sorting', () => {
    const NAMES = ['Early', 'Important', 'Evening'];
    const tasks = () => [
        todayTask('Evening', { scheduledPerformDateTime: `${TODAY}T18:00:00`, importance: 3, displayOrder: 0 }),
        todayTask('Early', { scheduledPerformDateTime: `${TODAY}T09:00:00`, importance: 1, displayOrder: 1 }),
        todayTask('Important', { scheduledPerformDateTime: `${TODAY}T16:00:00`, importance: 9, displayOrder: 2 }),
    ];

    it('starts by priority, sorts by time from the pill, and offers custom only after a drag', async () => {
        const user = userEvent.setup();
        await renderHome({ tasks: tasks() });
        await screen.findByText('Early');
        expect(taskNamesInOrder(NAMES)).toEqual(['Important', 'Early', 'Evening']);

        await user.click(screen.getByRole('button', { name: 'Task order: Priority' }));
        expect(screen.queryByRole('menuitemradio', { name: /Custom/ })).not.toBeInTheDocument();
        await user.click(screen.getByRole('menuitemradio', { name: /Sort by time/ }));

        await waitFor(() => expect(taskNamesInOrder(NAMES)).toEqual(['Early', 'Important', 'Evening']));

        await user.click(screen.getByRole('button', { name: 'Task order: Time' }));
        await user.click(screen.getByRole('menuitemradio', { name: /Sort by priority/ }));

        await waitFor(() => expect(taskNamesInOrder(NAMES)).toEqual(['Important', 'Early', 'Evening']));
    });

    it('switches to custom on a drag, keeping the rest as it was shown, and can return to it', async () => {
        const user = userEvent.setup();
        await renderHome({ tasks: tasks() });
        await screen.findByText('Early');

        dragAbove('Evening', 'Early');

        const pill = await screen.findByRole('button', { name: 'Task order: Custom' });
        await waitFor(() => expect(taskNamesInOrder(NAMES)).toEqual(['Important', 'Evening', 'Early']));

        await user.click(pill);
        await user.click(screen.getByRole('menuitemradio', { name: /Sort by priority/ }));
        await waitFor(() => expect(taskNamesInOrder(NAMES)).toEqual(['Important', 'Early', 'Evening']));

        await user.click(await screen.findByRole('button', { name: 'Task order: Priority' }));
        await user.click(screen.getByRole('menuitemradio', { name: /Custom/ }));
        await waitFor(() => expect(taskNamesInOrder(NAMES)).toEqual(['Important', 'Evening', 'Early']));
    });

    it('keeps the chosen sort while a just-completed task holds its place', async () => {
        const user = userEvent.setup();
        window.localStorage.setItem('claritard:anonymous:home-task-sort', JSON.stringify({ automatic: 'time' }));
        await renderHome({ tasks: tasks() });

        await user.click(await screen.findByRole('checkbox', { name: 'Complete task Evening' }));

        expect(taskNamesInOrder(NAMES)).toEqual(['Early', 'Important', 'Evening']);
    });

    it('goes back to the last automatic sort on a new day', async () => {
        const stored = { automatic: 'time', customDayKey: '2026-11-25', customSelected: true };
        window.localStorage.setItem('claritard:anonymous:home-task-sort', JSON.stringify(stored));

        await renderHome({ tasks: tasks() });

        expect(await screen.findByRole('button', { name: 'Task order: Time' })).toBeInTheDocument();
        expect(taskNamesInOrder(NAMES)).toEqual(['Early', 'Important', 'Evening']);
    });
});

describe('Home and tasks with a date range', () => {
    const passport = () => todayTask('Renew passport', { scheduledEndDate: '2026-11-30' });

    it('counts the day done without a range task that has days left', async () => {
        await renderHome({
            tasks: [todayTask('Write report', { completed: true, completionDateTime: `${TODAY}T10:00:00` }), passport()],
        });

        expect(await screen.findByText('All done now. Congrats!')).toBeInTheDocument();
    });

    it('can leave range tasks off Home until their last day', async () => {
        const user = userEvent.setup();
        await renderHome({ tasks: [todayTask('Write report'), passport()] });
        await screen.findByText('Renew passport');

        await user.click(screen.getByRole('button', { name: /Task order/ }));
        await user.click(screen.getByRole('menuitemcheckbox', { name: /Show tasks with a date range/ }));

        await waitFor(() => expect(screen.queryByText('Renew passport')).not.toBeInTheDocument());
        expect(screen.getByText('Write report')).toBeInTheDocument();
    });
});
