import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { CalendarEvent } from '../../types/CalendarEvent';
import { CalendarEventForm } from './CalendarEventForm';

const second = 'instant:2030-01-02T10:00:00.000Z';
const daily: CalendarEvent = {
    id: 'standup', calendarId: 'home', title: 'Standup', description: '', allDay: false,
    startDate: null, endDate: null, startTime: '2030-01-01T10:00:00Z', endTime: '2030-01-01T10:15:00Z',
    timeZone: 'UTC', status: 'CONFIRMED', recurrenceFrequency: 'DAILY', recurrenceEndDate: null,
    recurrenceInterval: null, recurrenceUnit: null, cancelledOccurrenceKeys: [], occurrenceOverrides: [],
    reminderMinutesBefore: 1440,
    // The server writes the same instant without milliseconds.
    occurrenceReminders: [{ occurrenceKey: 'instant:2030-01-02T10:00:00Z', minutesBefore: 15 }],
    createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
};

describe('A repeating event reminder', () => {
    it('shows the date its own reminder and saves a change for the choice made', async () => {
        const user = userEvent.setup();
        const onSave = vi.fn(async () => {});
        render(
            <CalendarEventForm initialDate="2030-01-02" event={daily} calendars={[]} visibleCalendars={[]}
                occurrenceKey={second} occurrenceDate="2030-01-02" onSave={onSave} onCancel={() => {}} />,
        );
        const reminder = screen.getByRole('combobox', { name: /remind me/i });
        expect(reminder).toHaveTextContent('15 minutes before');

        await user.click(reminder);
        await user.click(screen.getByRole('option', { name: '1 hour before' }));
        await user.click(screen.getByRole('button', { name: 'All occurrences' }));
        await user.click(screen.getByRole('button', { name: /save/i }));

        expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
            reminderMinutesBefore: 1440,
            reminderChange: { scope: 'SERIES', occurrenceKey: second, minutesBefore: 60 },
        }));
    });
});
