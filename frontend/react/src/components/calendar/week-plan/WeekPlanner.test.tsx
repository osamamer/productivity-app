import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { makeTask } from '../../../test/fakeBackend';
import type { StatDefinition } from '../../../types/Stats';
import { PLAN_SLOT_HEIGHT, WeekPlanner } from './WeekPlanner';
import { PLAN_DAY_START_HOUR, PLAN_SLOT_MINUTES } from './weekPlan';

const weekStart = new Date('2026-12-06T00:00:00');
const SLOTS_PER_HOUR = 60 / PLAN_SLOT_MINUTES;

const stats = [
    { id: 'gym', name: 'Gym', type: 'BOOLEAN', displayOrder: 0 },
    { id: 'read', name: 'Reading', type: 'BOOLEAN', displayOrder: 1 },
    { id: 'sleep', name: 'Sleep', type: 'DURATION', displayOrder: 2 },
] as StatDefinition[];

function yAt(hour: number, minutes = 0) {
    return ((hour - PLAN_DAY_START_HOUR) * SLOTS_PER_HOUR + minutes / PLAN_SLOT_MINUTES) * PLAN_SLOT_HEIGHT + 1;
}

function clickAt(day: string, hour: number, minutes = 0) {
    fireEvent.click(screen.getByTestId(`plan-day-${day}`), { clientY: yAt(hour, minutes) });
}

function dispatchPointer(target: Element | Window, type: string, init: MouseEventInit = {}) {
    // jsdom lacks PointerEvent, so MouseEvent is needed to carry clientX/clientY/button.
    fireEvent(target, new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
}

describe('WeekPlanner', () => {
    beforeEach(() => {
        vi.useFakeTimers({ now: new Date('2026-12-07T10:00:00'), shouldAdvanceTime: true, toFake: ['Date'] });
    });
    afterEach(() => vi.useRealTimers());

    function renderPlanner({ onSave = vi.fn().mockResolvedValue(undefined), onClose = vi.fn(), onChangeWeek = vi.fn() } = {}) {
        render(
            <WeekPlanner
                weekStart={weekStart}
                items={[
                    { id: 'standup', title: 'Standup', start: '2026-12-08T09:00:00', end: '2026-12-08T09:30:00' },
                    { id: 'trip', title: 'Trip', start: '2026-12-10', end: '2026-12-11', allDay: true, extendedProps: { eventType: 'calendarEvent' } },
                ]}
                tasks={[makeTask({ taskId: 'gym-wed', name: 'Gym', linkedStatDefinitionId: 'gym', statScheduleWeekStart: '2026-12-06', scheduledPerformDateTime: '2026-12-09T18:00:00' })]}
                statDefinitions={stats}
                onClose={onClose}
                onSave={onSave}
                onChangeWeek={onChangeWeek}
            />,
        );
        return { onSave, onClose, onChangeWeek };
    }

    it('shows events, all-day items, and a searchable stat picker', async () => {
        const user = userEvent.setup();
        renderPlanner();

        expect(screen.getByText('Standup')).toBeInTheDocument();
        expect(screen.getByText('Trip')).toBeInTheDocument();
        const picker = screen.getByRole('combobox', { name: 'Stat to plan' });
        expect(picker).toHaveValue('Gym');

        await user.click(picker);
        expect(screen.getByRole('option', { name: /Reading/ })).toBeInTheDocument();
        expect(screen.queryByRole('option', { name: /Sleep/ })).not.toBeInTheDocument();
    });

    it('shows a ghost preview on hover, warns on overlap, and marks past time', () => {
        renderPlanner();

        dispatchPointer(screen.getByTestId('plan-day-2026-12-08'), 'pointermove', { clientY: yAt(9) });
        expect(screen.getByTestId('plan-preview')).toHaveTextContent('Gym');
        expect(screen.getByTestId('plan-preview')).toHaveTextContent('Overlaps Standup');

        dispatchPointer(screen.getByTestId('plan-day-2026-12-06'), 'pointermove', { clientY: yAt(12) });
        expect(screen.getByTestId('plan-preview')).toHaveTextContent('In the past');
    });

    it('places the picked stat with the chosen duration and saves only what changed', async () => {
        const user = userEvent.setup();
        const { onSave } = renderPlanner();

        await user.click(screen.getByRole('combobox', { name: 'Stat to plan' }));
        await user.click(screen.getByRole('option', { name: /Reading/ }));
        await user.click(screen.getByRole('combobox', { name: 'Duration' }));
        await user.click(screen.getByRole('option', { name: '1h 30m' }));

        clickAt('2026-12-10', 21);
        clickAt('2026-12-11', 21);

        expect(screen.getByText('2 unsaved changes')).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Save plan' }));
        expect(onSave).toHaveBeenCalledWith('2026-12-06', {
            read: [
                { at: '2026-12-10T21:00', durationMinutes: 90 },
                { at: '2026-12-11T21:00', durationMinutes: 90 },
            ],
        });
    });

    it('drags a planned stat to another day and time as one change', async () => {
        const user = userEvent.setup();
        const { onSave } = renderPlanner();

        const block = screen.getByRole('button', { name: 'Gym at Wed 6:00 PM' });
        dispatchPointer(block, 'pointerdown', { button: 0, clientX: 100, clientY: yAt(18) });
        dispatchPointer(screen.getByTestId('plan-day-2026-12-10'), 'pointermove', { clientX: 200, clientY: yAt(14) });
        dispatchPointer(window, 'pointerup');

        expect(screen.getByText('1 unsaved change')).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Save plan' }));
        expect(onSave).toHaveBeenCalledWith('2026-12-06', {
            gym: [{ at: '2026-12-10T14:00', durationMinutes: 60 }],
        });
    });

    it('removes a stat via its × button, supports undo, and confirms before discarding on close', async () => {
        const user = userEvent.setup();
        const { onClose } = renderPlanner();

        await user.click(screen.getByRole('button', { name: 'Remove Gym at Wed 6:00 PM' }));
        expect(screen.getByText('1 unsaved change')).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Undo' }));
        expect(screen.queryByText(/unsaved change/)).not.toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Redo' }));
        await user.click(screen.getByRole('button', { name: 'Back to the calendar' }));
        expect(screen.getByText(/Discard 1 unsaved change/)).toBeInTheDocument();
        expect(onClose).not.toHaveBeenCalled();

        await user.click(screen.getByRole('button', { name: 'Discard' }));
        expect(onClose).toHaveBeenCalledOnce();
    });

    it('stays open and shows an error if saving fails', async () => {
        const user = userEvent.setup();
        const onSave = vi.fn().mockRejectedValue(new Error('Network down'));
        const { onClose } = renderPlanner({ onSave });

        clickAt('2026-12-12', 8);
        await user.click(screen.getByRole('button', { name: 'Save plan' }));

        expect(await screen.findByText('Network down')).toBeInTheDocument();
        expect(onClose).not.toHaveBeenCalled();
    });
});
