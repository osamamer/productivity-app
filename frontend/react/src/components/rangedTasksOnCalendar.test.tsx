import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { makeTask } from '../test/fakeBackend';
import { renderPage } from '../test/renderPage';
import { API } from '../test/server';

describe('A task that may be done on any of several days', () => {
    it('is on each of those days in the calendar, marked with which day of the range it is', async () => {
        const passport = makeTask({
            name: 'Renew passport', scheduledPerformDateTime: '2026-12-07T10:00:00', scheduledEndDate: '2026-12-10', calendarId: 'mine',
        });
        await renderPage(async () => {
            const { CalendarPage } = await import('../pages/CalendarPage');
            return <CalendarPage />;
        }, {
            now: '2026-12-07T10:00:00Z',
            path: '/calendar',
            tasks: [passport],
            handlers: [
                http.get(`${API}/api/v1/tasks/main`, () => HttpResponse.json([passport])),
                http.get(`${API}/api/v1/calendars`, () => HttpResponse.json([
                    { id: 'mine', name: 'Mine', color: 'blue', displayOrder: 0, defaultCalendar: true, visible: true },
                ])),
            ],
        });

        const marks = await screen.findAllByRole('img', { name: /^Day \d of 4$/ });
        const shown = marks.map(mark => [
            mark.closest<HTMLElement>('[data-date]')?.dataset.date,
            mark.getAttribute('aria-label'),
        ]);
        expect(shown).toEqual([
            ['2026-12-07', 'Day 1 of 4'], ['2026-12-08', 'Day 2 of 4'], ['2026-12-09', 'Day 3 of 4'], ['2026-12-10', 'Day 4 of 4'],
        ]);
    });
});
