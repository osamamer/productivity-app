import { afterEach, describe, expect, it } from 'vitest';

import {
    CALENDAR_DISPLAY_PREFERENCES_KEY,
    readCalendarDisplayPreferences,
    writeCalendarDisplayPreferences,
} from './calendarDisplayPreferences';

afterEach(() => window.localStorage.clear());

describe('calendar display preferences', () => {
    it('shows only events and one-off tasks on a device with no saved choice', () => {
        const preferences = readCalendarDisplayPreferences();

        for (const view of ['month', 'week'] as const) {
            expect(preferences[view]).toMatchObject({
                showTasks: true,
                showDailyRecurringTasks: false,
                showStatTasks: false,
                showStats: false,
                showChunks: false,
            });
        }
    });

    it('keeps a saved choice exactly as it was saved', () => {
        const saved = readCalendarDisplayPreferences();
        saved.week = { ...saved.week, showDailyRecurringTasks: true, showChunks: true };
        saved.month = { ...saved.month, showStats: true, showTasks: false };
        writeCalendarDisplayPreferences(saved);

        expect(readCalendarDisplayPreferences()).toEqual(saved);
    });

    it('keeps showing everything a device saved before the noisy switches existed', () => {
        window.localStorage.setItem(CALENDAR_DISPLAY_PREFERENCES_KEY, JSON.stringify({
            month: { showTasks: true, taskStatus: 'all' },
            week: { showTasks: false },
        }));

        const preferences = readCalendarDisplayPreferences();

        expect(preferences.month).toMatchObject({
            showTasks: true,
            taskStatus: 'all',
            showDailyRecurringTasks: true,
            showStatTasks: true,
            showStats: true,
            showChunks: true,
        });
        expect(preferences.week).toMatchObject({ showTasks: false, showDailyRecurringTasks: true, showChunks: true });
    });

    it('keeps the old flat preference shape for month and shows everything in week', () => {
        window.localStorage.setItem(CALENDAR_DISPLAY_PREFERENCES_KEY, JSON.stringify({ showStats: false }));

        const preferences = readCalendarDisplayPreferences();

        expect(preferences.month).toMatchObject({ showStats: false, showChunks: true });
        expect(preferences.week).toMatchObject({ showStats: true, showDailyRecurringTasks: true });
    });
});
