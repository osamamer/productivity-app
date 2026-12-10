import type { TaskRecurrenceDraft, TaskRecurrenceFrequency } from './TaskRecurrence';
import type { TaskPomodoroStats } from './TaskPomodoroStats';

export interface Task   {
    taskId: string;
    name: string;
    description: string;
    completed: boolean;
    creationDateTime: string;
    creationDate: string;
    scheduledPerformDateTime: string | null;
    /** Last day of a date range; see `shared/taskWindow.ts`. */
    scheduledEndDate?: string | null;
    timeZone?: string;
    reminderMinutesBefore?: number | null;
    completionDateTime: string;
    parentId: string;
    tag: string;
    importance: number;
    displayOrder: number;
    mentalThreadId: string | null;
    projectId: string | null;
    /** Set when the task belongs to its project through a checkpoint. */
    checkpointId?: string | null;
    taskSeriesId: string | null;
    recurrenceFrequency?: TaskRecurrenceFrequency;
    calendarId?: string;
    linkedStatDefinitionId?: string | null;
    /** The week (its Sunday) a stat task was planned for, when it was planned as part of a week. */
    statScheduleWeekStart?: string | null;
    /** How long a stat task placed by the week planner is meant to take, in minutes. */
    plannedDurationMinutes?: number | null;
    seriesOccurrenceAt: string | null;
    skipped: boolean;
    statLinked?: boolean;
    focusHistory?: TaskPomodoroStats;
    optimisticRecurrence?: TaskRecurrenceDraft;
}

export type TaskUpdate = Partial<Task> & {
    calendarScope?: 'occurrence' | 'series';
};
