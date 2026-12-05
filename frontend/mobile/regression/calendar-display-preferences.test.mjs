import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_DISPLAY_PREFERENCES,
  isEventShownInCalendar,
  isTaskShownInCalendar,
  readDisplayPreferences,
} from '../src/lib/calendarDisplayPreferences.ts';

test('a device with no saved choice shows just events and one-off tasks', () => {
  const preferences = readDisplayPreferences(null);

  assert.equal(preferences.showTasks, true);
  assert.equal(preferences.showDailyRecurringTasks, false);
  assert.equal(preferences.showStats, false);
  assert.equal(preferences.showChunks, false);
});

test('fresh defaults hide daily repeating tasks but keep one-off and other repeating tasks', () => {
  assert.equal(isTaskShownInCalendar({ recurrenceFrequency: 'DAILY' }, DEFAULT_DISPLAY_PREFERENCES), false);
  assert.equal(isTaskShownInCalendar({ recurrenceFrequency: 'WEEKLY' }, DEFAULT_DISPLAY_PREFERENCES), true);
  assert.equal(isTaskShownInCalendar({ recurrenceFrequency: null }, DEFAULT_DISPLAY_PREFERENCES), true);
  assert.equal(isTaskShownInCalendar({}, DEFAULT_DISPLAY_PREFERENCES), true);
});

test('fresh defaults hide planned chunks and planned focus but keep plain events', () => {
  assert.equal(isEventShownInCalendar({ activityId: 'reading', taskId: null }, DEFAULT_DISPLAY_PREFERENCES), false);
  assert.equal(isEventShownInCalendar({ activityId: null, taskId: 'task-1' }, DEFAULT_DISPLAY_PREFERENCES), false);
  assert.equal(isEventShownInCalendar({ activityId: null, taskId: null }, DEFAULT_DISPLAY_PREFERENCES), true);
});

test('a saved choice is read back exactly as saved', () => {
  const saved = {
    ...DEFAULT_DISPLAY_PREFERENCES,
    viewMode: 'week',
    showDailyRecurringTasks: true,
    showChunks: true,
    taskStatus: 'open',
    priorityFilters: [9],
    selectedStatIds: ['sleep'],
  };

  assert.deepEqual(readDisplayPreferences(JSON.stringify(saved)), saved);
});

test('preferences saved before the noisy switches existed keep showing everything', () => {
  const preferences = readDisplayPreferences(JSON.stringify({ viewMode: 'week', showTasks: true }));

  assert.equal(preferences.viewMode, 'week');
  assert.equal(preferences.showDailyRecurringTasks, true);
  assert.equal(preferences.showStats, true);
  assert.equal(preferences.showChunks, true);
  assert.equal(isEventShownInCalendar({ activityId: 'reading' }, preferences), true);
});

test('unreadable preferences fall back to the fresh defaults', () => {
  assert.deepEqual(readDisplayPreferences('not json'), DEFAULT_DISPLAY_PREFERENCES);
});
