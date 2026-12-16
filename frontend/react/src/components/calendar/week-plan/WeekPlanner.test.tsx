import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { makeTask } from '../../../test/fakeBackend';
import type { StatDefinition } from '../../../types/Stats';
import { PLAN_SLOT_HEIGHT, WeekPlanner } from './WeekPlanner';
import { PLAN_DAY_START_HOUR, PLAN_SLOT_MINUTES, type CalendarItem } from './weekPlan';
import { DAY_TEMPLATE_DRAG_TYPE } from '../DayTemplatePanel';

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

    describe('the calendar\'s own events', () => {
        const review: CalendarItem = {
            id: 'review:2026-12-08', title: 'Review', start: new Date('2026-12-08T14:00:00'), end: new Date('2026-12-08T15:00:00'),
            extendedProps: { eventType: 'calendarEvent', calendarEventId: 'review', calendarEventOccurrenceKey: '2026-12-08' },
        };
        const imported: CalendarItem = {
            id: 'school:2026-12-09', title: 'School run', start: new Date('2026-12-09T15:00:00'), end: new Date('2026-12-09T15:30:00'),
            editable: false, extendedProps: { eventType: 'calendarEvent', calendarEventId: 'school', calendarEventOccurrenceKey: '2026-12-09' },
        };

        function renderWithEvents() {
            const handlers = {
                onOpenItem: vi.fn(),
                onMoveItem: vi.fn().mockResolvedValue(undefined),
                onCreateEvent: vi.fn(),
                onApplyTemplate: vi.fn(),
            };
            render(
                <WeekPlanner
                    weekStart={weekStart}
                    items={[review, imported]}
                    tasks={[]}
                    statDefinitions={stats}
                    onClose={vi.fn()}
                    onSave={vi.fn()}
                    {...handlers}
                />,
            );
            return handlers;
        }

        it('opens an event for editing when it is clicked', () => {
            const { onOpenItem, onMoveItem } = renderWithEvents();

            const block = screen.getByRole('button', { name: 'Review at Tue 2:00 PM' });
            dispatchPointer(block, 'pointerdown', { button: 0, clientX: 100, clientY: yAt(14) });
            dispatchPointer(window, 'pointerup', { clientX: 100, clientY: yAt(14) });

            expect(onOpenItem).toHaveBeenCalledWith(review, { top: yAt(14), left: 100 });
            expect(onMoveItem).not.toHaveBeenCalled();
        });

        it('moves an event to another day and time by dragging it', () => {
            const { onMoveItem, onOpenItem } = renderWithEvents();

            const block = screen.getByRole('button', { name: 'Review at Tue 2:00 PM' });
            dispatchPointer(block, 'pointerdown', { button: 0, clientX: 100, clientY: yAt(14) });
            dispatchPointer(screen.getByTestId('plan-day-2026-12-10'), 'pointermove', { clientX: 300, clientY: yAt(16, 30) });
            dispatchPointer(window, 'pointerup');

            expect(onMoveItem).toHaveBeenCalledWith(review, {
                start: new Date('2026-12-10T16:30:00'),
                end: new Date('2026-12-10T17:30:00'),
            });
            expect(onOpenItem).not.toHaveBeenCalled();
            expect(screen.getByRole('button', { name: 'Review at Thu 4:30 PM' })).toBeInTheDocument();
        });

        it('changes an event\'s length by dragging its bottom edge', () => {
            const { onMoveItem } = renderWithEvents();

            dispatchPointer(screen.getByTestId('resize-review:2026-12-08'), 'pointerdown', { button: 0, clientX: 100, clientY: yAt(15) });
            dispatchPointer(screen.getByTestId('plan-day-2026-12-08'), 'pointermove', { clientX: 100, clientY: yAt(16, 15) });
            dispatchPointer(window, 'pointerup');

            expect(onMoveItem).toHaveBeenCalledWith(review, {
                start: new Date('2026-12-08T14:00:00'),
                end: new Date('2026-12-08T16:30:00'),
            });
        });

        it('opens an imported event on click but does not let it be dragged', () => {
            const { onOpenItem } = renderWithEvents();

            const block = screen.getByRole('button', { name: 'School run at Wed 3:00 PM' });
            expect(screen.queryByTestId('resize-school:2026-12-09')).not.toBeInTheDocument();
            fireEvent.click(block, { clientX: 50, clientY: 60 });

            expect(onOpenItem).toHaveBeenCalledWith(imported, { top: 60, left: 50 });
        });

        it('adds an event by clicking or dragging on free time in Events mode', async () => {
            const user = userEvent.setup();
            const { onCreateEvent } = renderWithEvents();
            await user.click(screen.getByRole('button', { name: 'Events' }));
            const wednesday = screen.getByTestId('plan-day-2026-12-09');

            dispatchPointer(wednesday, 'pointerdown', { button: 0, clientY: yAt(9) });
            dispatchPointer(window, 'pointerup', { clientX: 10, clientY: yAt(9) });
            expect(onCreateEvent).toHaveBeenLastCalledWith(
                { start: new Date('2026-12-09T09:00:00'), end: new Date('2026-12-09T10:00:00') },
                { top: yAt(9), left: 10 },
            );

            dispatchPointer(wednesday, 'pointerdown', { button: 0, clientY: yAt(11) });
            dispatchPointer(wednesday, 'pointermove', { clientY: yAt(12, 15) });
            expect(screen.getByTestId('plan-preview')).toHaveTextContent('New event');
            dispatchPointer(window, 'pointerup', { clientX: 10, clientY: yAt(12, 15) });
            expect(onCreateEvent).toHaveBeenLastCalledWith(
                { start: new Date('2026-12-09T11:00:00'), end: new Date('2026-12-09T12:30:00') },
                { top: yAt(12, 15), left: 10 },
            );
            expect(screen.queryByText(/unsaved change/)).not.toBeInTheDocument();
        });

        it('applies a day template dropped onto a day', () => {
            const { onApplyTemplate } = renderWithEvents();
            const friday = screen.getByTestId('plan-day-2026-12-11');
            const dataTransfer = { types: [DAY_TEMPLATE_DRAG_TYPE], getData: () => 'workday', dropEffect: 'none' };

            fireEvent.dragOver(friday, { dataTransfer });
            fireEvent.drop(friday, { dataTransfer });

            expect(onApplyTemplate).toHaveBeenCalledWith('workday', '2026-12-11');
        });
    });
});
