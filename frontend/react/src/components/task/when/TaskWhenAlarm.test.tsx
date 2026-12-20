import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { renderPage } from '../../../test/renderPage';
import { API } from '../../../test/server';
import type { WhenDraft } from './whenModel';

const task: WhenDraft = {
    date: '2030-03-07', endDate: '', time: '09:00', reminderMinutesBefore: 0,
    repeat: { kind: 'NONE', every: 1, days: [], until: null }, repeatSubtasks: false,
};

async function openPopup(value: WhenDraft, repeating = false) {
    const user = userEvent.setup();
    const saved: unknown[] = [];
    const onSave = vi.fn();
    await renderPage(async () => {
        const { TaskWhenField } = await import('./TaskWhenField');
        return <TaskWhenField value={value} repeating={repeating} canRepeat showRepeatSubtasks={false} alarmTaskId="t1" onSave={onSave} />;
    }, {
        handlers: [
            http.get(`${API}/api/v1/alarms/tasks/t1`, () => HttpResponse.json({ kind: 'NOTIFICATION', escalateAfterMinutes: null, options: null })),
            http.put(`${API}/api/v1/alarms/tasks/t1`, async ({ request }) => {
                saved.push(await request.json());
                return HttpResponse.json({});
            }),
        ],
    });
    await user.click(await screen.findByRole('button', { name: /^When:/ }));
    return { user, saved, onSave };
}

describe('choosing an alarm in the date popup', () => {
    it('turns the reminder of a task into an alarm on Done, without saving the schedule again', async () => {
        const { user, saved, onSave } = await openPopup(task);

        await user.click(await screen.findByRole('button', { name: 'Alarm' }));
        expect(screen.getByLabelText(/^Snooze \(minutes\)/)).toBeVisible();
        await user.click(screen.getByRole('button', { name: 'Done' }));

        await waitFor(() => expect(saved).toEqual([expect.objectContaining({ kind: 'ALARM', scope: 'OCCURRENCE' })]));
        expect(onSave).not.toHaveBeenCalled();
    });

    it('asks whether the alarm is for one occurrence or all of them', async () => {
        const { user, saved } = await openPopup({ ...task, repeat: { kind: 'DAILY', every: 1, days: [], until: null } }, true);

        await user.click(await screen.findByRole('button', { name: 'Alarm' }));
        await user.click(screen.getByRole('button', { name: 'All occurrences' }));
        await user.click(screen.getByRole('button', { name: 'Done' }));

        await waitFor(() => expect(saved).toEqual([expect.objectContaining({ kind: 'ALARM', scope: 'SERIES' })]));
    });

    it('offers the choice only once there is a reminder', async () => {
        const { user } = await openPopup({ ...task, reminderMinutesBefore: null });

        expect(screen.queryByRole('button', { name: 'Alarm' })).not.toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'At time' }));
        expect(await screen.findByRole('button', { name: 'Alarm' })).toBeInTheDocument();
    });
});
