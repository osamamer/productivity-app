import type { CalendarEvent, Task } from '../types/models';

export type TaskStatusFilter = 'all' | 'open' | 'completed';
export type CalendarViewMode = 'month' | 'week' | 'day';

export interface CalendarDisplayPreferences {
  viewMode: CalendarViewMode;
  showTasks: boolean;
  showDailyRecurringTasks: boolean;
  showStats: boolean;
  showChunks: boolean;
  taskStatus: TaskStatusFilter;
  priorityFilters: number[];
  selectedStatIds: string[] | null;
}

export const DISPLAY_PREFERENCES_KEY = 'mobile.calendar-display-preferences';
export const PRIORITY_OPTIONS = [
  { label: 'Low', value: 3, color: '#1976d2' },
  { label: 'Medium', value: 6, color: '#eab308' },
  { label: 'High', value: 9, color: '#ef4444' },
] as const;

/** A device with no saved choice shows just events and one-off tasks; the noisy layers are opt-in. */
export const DEFAULT_DISPLAY_PREFERENCES: CalendarDisplayPreferences = {
  viewMode: 'month',
  showTasks: true,
  showDailyRecurringTasks: false,
  showStats: false,
  showChunks: false,
  taskStatus: 'all',
  priorityFilters: [3, 6, 9],
  selectedStatIds: null,
};

// Fills fields missing from preferences saved before those switches existed with what the
// device showed back then, so a saved choice never changes under the user.
const SAVED_PREFERENCE_FALLBACK: CalendarDisplayPreferences = {
  ...DEFAULT_DISPLAY_PREFERENCES,
  showDailyRecurringTasks: true,
  showStats: true,
  showChunks: true,
};

function savedBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

export function readDisplayPreferences(value: string | null): CalendarDisplayPreferences {
  if (!value) return DEFAULT_DISPLAY_PREFERENCES;
  try {
    const parsed = JSON.parse(value) as Partial<CalendarDisplayPreferences> | null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return DEFAULT_DISPLAY_PREFERENCES;
    const fallback = SAVED_PREFERENCE_FALLBACK;
    return {
      viewMode: parsed.viewMode === 'week' || parsed.viewMode === 'day' ? parsed.viewMode : fallback.viewMode,
      showTasks: savedBoolean(parsed.showTasks, fallback.showTasks),
      showDailyRecurringTasks: savedBoolean(parsed.showDailyRecurringTasks, fallback.showDailyRecurringTasks),
      showStats: savedBoolean(parsed.showStats, fallback.showStats),
      showChunks: savedBoolean(parsed.showChunks, fallback.showChunks),
      taskStatus: parsed.taskStatus === 'open' || parsed.taskStatus === 'completed' ? parsed.taskStatus : fallback.taskStatus,
      priorityFilters: Array.isArray(parsed.priorityFilters)
        ? parsed.priorityFilters.filter(item => PRIORITY_OPTIONS.some(option => option.value === item))
        : fallback.priorityFilters,
      selectedStatIds: Array.isArray(parsed.selectedStatIds)
        ? parsed.selectedStatIds.filter((item): item is string => typeof item === 'string')
        : null,
    };
  } catch {
    return DEFAULT_DISPLAY_PREFERENCES;
  }
}

export function isTaskShownInCalendar(task: Pick<Task, 'recurrenceFrequency'>, preferences: CalendarDisplayPreferences): boolean {
  return preferences.showDailyRecurringTasks || task.recurrenceFrequency !== 'DAILY';
}

/** Chunks (planned activity time) and planned focus are events tied to an activity or a task. */
export function isEventShownInCalendar(event: Pick<CalendarEvent, 'activityId' | 'taskId'>, preferences: CalendarDisplayPreferences): boolean {
  return preferences.showChunks || (!event.activityId && !event.taskId);
}
