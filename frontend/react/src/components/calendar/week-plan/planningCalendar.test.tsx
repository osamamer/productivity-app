import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { makeEvent } from '../../../test/fakeBackend';
import { renderPage } from '../../../test/renderPage';
import { API } from '../../../test/server';
import type { CalendarEvent, CalendarEventInput } from '../../../types/CalendarEvent';
import type { DayTemplate } from '../../../types/DayTemplate';
import { PLAN_SLOT_HEIGHT } from './WeekPlanner';
import { PLAN_DAY_START_HOUR, PLAN_SLOT_MINUTES } from './weekPlan';

const CALENDAR = { id: 'calendar-1', name: 'Mine', color: 'blue', displayOrder: 0, defaultCalendar: true, visible: true };
const WORKDAY: DayTemplate = {
    id: 'workday', name: 'Workday', createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z', tasks: [],
    events: [{
        id: 'standup', displayOrder: 0, calendarId: 'calendar-1', title: 'Standup', description: '', allDay: false,
        startTime: '09:00:00', endTime: '09:15:00', timeZone: 'UTC', reminderMinutesBefore: null, status: 'CONFIRMED',
    }],
};

function yAt(hour: number, minutes = 0) {
    return ((hour - PLAN_DAY_START_HOUR) * (60 / PLAN_SLOT_MINUTES) + minutes / PLAN_SLOT_MINUTES) * PLAN_SLOT_HEIGHT + 1;
}

function dispatchPointer(target: Element | Window, type: string, init: MouseEventInit = {}) {
    fireEvent(target, new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
}

async function openPlanner(events: CalendarEvent[]) {
    const applied: string[] = [];
    const saved: { id: string; body: CalendarEventInput }[] = [];
    const backend = await renderPage(async () => {
        const { CalendarPage } = await import('../../../pages/CalendarPage');
        return <CalendarPage />;
    }, {
        now: '2026-12-07T10:00:00Z',
        path: '/calendar',
        events,
        handlers: [
            http.get(`${API}/api/v1/tasks/main`, () => HttpResponse.json([])),
            http.get(`${API}/api/v1/calendars`, () => HttpResponse.json([CALENDAR])),
            http.get(`${API}/api/v1/day-templates`, () => HttpResponse.json([WORKDAY])),
            http.post(`${API}/api/v1/day-templates/:id/apply`, async ({ request }) => {
                const { date } = await request.json() as { date: string };
                applied.push(date);
                return HttpResponse.json({
                    templateId: 'workday', templateName: 'Workday', date, tasks: [],
                    events: [makeEvent({ title: 'Standup', startTime: `${date}T09:00:00.000Z`, endTime: `${date}T09:15:00.000Z` })],
                });
            }),
            http.put(`${API}/api/v1/events/:id`, async ({ params, request }) => {
                const body = await request.json() as CalendarEventInput;
                saved.push({ id: String(params.id), body });
                const original = events.find(event => event.id === params.id)!;
                return HttpResponse.json({ ...original, ...body });
            }),
        ],
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Plan stats into this week' }));
    await screen.findByTestId('week-planner');
    return { backend, applied, saved };
}

describe('Planning the week', () => {
    it('applies a day template to several days of the week at once', async () => {
        const user = userEvent.setup();
        const { applied } = await openPlanner([]);

        await user.click(screen.getByRole('button', { name: /Templates/ }));
        await user.click(await screen.findByRole('button', { name: /Workday\. View contents or drag to apply/ }));
        const days = await screen.findByRole('group', { name: 'Days to apply the template to' });
        await user.click(within(days).getByRole('button', { name: 'Tue 8' }));
        await user.click(within(days).getByRole('button', { name: 'Thu 10' }));
        await user.click(screen.getByRole('button', { name: 'Apply to 2 days' }));

        expect(await screen.findByText('Applied “Workday” to Tue 8 and Thu 10')).toBeInTheDocument();
        expect(applied).toEqual(['2026-12-08', '2026-12-10']);
        expect(await screen.findAllByRole('button', { name: /^Standup at / })).toHaveLength(2);
    });

    it('asks whether dragging a repeating event moves one date or all, and moves the series', async () => {
        const swim = makeEvent({
            id: 'swim', title: 'Swim', calendarId: 'calendar-1',
            startTime: '2026-12-01T18:00:00.000Z', endTime: '2026-12-01T19:00:00.000Z',
            recurrenceFrequency: 'WEEKLY', recurrenceInterval: 1, recurrenceUnit: 'WEEKS',
        });
        const { saved } = await openPlanner([swim]);

        const block = await screen.findByRole('button', { name: 'Swim at Tue 6:00 PM' });
        dispatchPointer(block, 'pointerdown', { button: 0, clientX: 100, clientY: yAt(18) });
        dispatchPointer(screen.getByTestId('plan-day-2026-12-09'), 'pointermove', { clientX: 200, clientY: yAt(19) });
        dispatchPointer(window, 'pointerup');

        expect(await screen.findByText(/“Swim” repeats/)).toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: 'All occurrences' }));

        await vi.waitFor(() => expect(saved).toHaveLength(1));
        expect(saved[0]).toEqual({
            id: 'swim',
            body: expect.objectContaining({ startTime: '2026-12-02T19:00:00.000Z', endTime: '2026-12-02T20:00:00.000Z', recurrenceFrequency: 'WEEKLY' }),
        });
    });

    it('opens an event for editing on click and starts a new one at the time drawn out', async () => {
        const user = userEvent.setup();
        const review = makeEvent({
            id: 'review', title: 'Review', calendarId: 'calendar-1',
            startTime: '2026-12-08T14:00:00.000Z', endTime: '2026-12-08T15:00:00.000Z',
        });
        await openPlanner([review]);

        const block = await screen.findByRole('button', { name: 'Review at Tue 2:00 PM' });
        dispatchPointer(block, 'pointerdown', { button: 0, clientX: 100, clientY: yAt(14) });
        dispatchPointer(window, 'pointerup', { clientX: 100, clientY: yAt(14) });
        expect(await screen.findByDisplayValue('Review')).toBeInTheDocument();
        await user.keyboard('{Escape}');
        expect(screen.getByTestId('week-planner')).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Events' }));
        const wednesday = screen.getByTestId('plan-day-2026-12-09');
        dispatchPointer(wednesday, 'pointerdown', { button: 0, clientY: yAt(11) });
        dispatchPointer(wednesday, 'pointermove', { clientY: yAt(12, 15) });
        dispatchPointer(window, 'pointerup', { clientX: 10, clientY: yAt(12, 15) });

        expect(await screen.findByRole('tab', { name: 'Event' })).toBeInTheDocument();
        expect(screen.getByLabelText('Start time', { selector: 'input' })).toHaveValue('11:00');
        expect(screen.getByLabelText('Finish time', { selector: 'input' })).toHaveValue('12:30');
    });
});
