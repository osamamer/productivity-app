import { TaskRecurrenceDay, TaskRecurrenceFrequency, TaskRecurrenceUnit } from './TaskRecurrence';

export type StatType = 'NUMBER' | 'BOOLEAN' | 'RANGE' | 'TIME' | 'DURATION';
export type StatMorality = 'GOOD' | 'BAD' | 'NEUTRAL' | 'NICE_TO_HAVE' | 'NICE_TO_AVOID';
export type StatEntryStatus = 'RECORDED' | 'NOT_PLANNED';
export type StatFeedback = 'CELEBRATE' | 'SAD' | 'NONE';
export type StatRecurrenceFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM';
export type StatRecurrenceDay =
    'MONDAY' | 'TUESDAY' | 'WEDNESDAY' | 'THURSDAY' | 'FRIDAY' | 'SATURDAY' | 'SUNDAY';

export type StatRecurringTaskDraft = {
    recurrenceFrequency: StatRecurrenceFrequency;
    recurrenceDaysOfWeek: StatRecurrenceDay[];
    timeOfDay: string;
    importance: number;
    taskName?: string;
};

export type StatWeeklyTaskScheduleDraft = {
    taskName: string;
    daysOfWeek: StatRecurrenceDay[];
    pastDaysOfWeek?: StatRecurrenceDay[];
    timeOfDay: string;
    importance: number;
    weekStartDate: string;
    weekCount: number;
};

export type StatWeeklyTaskSchedule = Omit<StatWeeklyTaskScheduleDraft, 'weekCount'> & {
    weekStartDate: string;
    pastDaysOfWeek: StatRecurrenceDay[];
};

export type StatTaskLinkReason = 'REPEATING_TASK' | 'PLANNED' | 'SAME_NAME';

export interface StatLinkedSeries {
    seriesId: string;
    name: string;
    /** Null for a lookalike: named like a linked task but not counting. */
    reason: StatTaskLinkReason | null;
    statsOwnRepeatingTask: boolean;
    active: boolean;
    recurrenceFrequency: Exclude<TaskRecurrenceFrequency, 'NONE'>;
    recurrenceInterval: number | null;
    recurrenceUnit: TaskRecurrenceUnit | null;
    recurrenceDaysOfWeek: TaskRecurrenceDay[];
    nextAt: string | null;
    upcomingCount: number;
    completedCount: number;
}

export interface StatLinkedOneOffTask {
    taskId: string;
    name: string;
    reason: StatTaskLinkReason;
    scheduledAt: string;
    completed: boolean;
}

export interface StatLinkedTasks {
    series: StatLinkedSeries[];
    tasks: StatLinkedOneOffTask[];
    lookalikeSeries: StatLinkedSeries[];
}

export interface StatDefinition {
    id: string;
    name: string;
    type: StatType;
    additionalInputTypes?: StatType[];
    unit?: string | null;
    morality?: StatMorality | null;
    minValue?: number;
    maxValue?: number;
    goodThreshold?: number | null;
    includeUnloggedDaysAsZero?: boolean;
    systemKey?: string;
    secret?: boolean;
    showOnStatsPage?: boolean;
    // Archived stats keep their history but leave the lists where stats are logged.
    archived?: boolean;
    recurringTaskSeriesId?: string | null;
    parentDefinitionId?: string | null;
    focusTaskName?: string | null;
    focusTaskNames?: string[];
    displayOrder: number;
    userId: string;
}

export interface StatEntry {
    id: string;
    statDefinitionId: string;
    statDefinition: StatDefinition;
    date: string; // 'YYYY-MM-DD'
    value: number;
    additionalValues?: Partial<Record<StatType, number>>;
    status?: StatEntryStatus;
    userId: string;
}

export interface StatFocusTimeEntry {
    date: string;
    totalFocusSeconds: number;
}

export interface CreateDefinitionRequest {
    name: string;
    type: StatType;
    additionalInputTypes?: StatType[];
    unit?: string;
    minValue?: number;
    maxValue?: number;
    morality?: StatMorality;
    goodThreshold?: number;
    createRecurringTask?: boolean;
    recurrenceFrequency?: StatRecurrenceFrequency;
    recurrenceDaysOfWeek?: StatRecurrenceDay[];
    timeOfDay?: string;
    recurringTaskImportance?: number;
    parentDefinitionId?: string | null;
    includeUnloggedDaysAsZero?: boolean;
}

export interface UpdateDefinitionRequest {
    name: string;
    morality?: StatMorality;
    goodThreshold?: number;
    additionalInputTypes?: StatType[];
    unit?: string;
    parentDefinitionId?: string | null;
    includeUnloggedDaysAsZero?: boolean;
}

export interface RecordEntryRequest {
    statDefinitionId: string;
    date?: string;
    value: number | null;
    status?: StatEntryStatus;
    additionalValues?: Partial<Record<StatType, number>>;
}

export interface StatSummary {
    checkInStreak: number;
    periodYesCount: number | null;    // BOOLEAN only
    booleanStreak: number | null;     // BOOLEAN only
    longestBooleanStreak?: number | null; // BOOLEAN only
    allTimeLongestBooleanStreak?: number | null; // BOOLEAN only
    periodAverage: number | null;     // NUMBER / RANGE / TIME / DURATION
    periodTotal: number | null;       // NUMBER / RANGE / TIME / DURATION
    periodHighest?: number | null;     // NUMBER / RANGE / TIME / DURATION
    personalBest?: number | null;        // all-time best following the stat's configured direction
    averageStartDate?: string | null;   // first day unlogged days could count as zero from
}

export interface StatBootstrapResponse {
    from: string;
    to: string;
    definitions: StatDefinition[];
    entries: Record<string, StatEntry[]>;
    summaries: Record<string, StatSummary>;
}

export type CorrelationStrength = 'STRONG' | 'MODERATE' | 'MILD' | 'NONE' | 'INSUFFICIENT_DATA' | 'NO_VARIATION';
export type CorrelationDirection = 'POSITIVE' | 'NEGATIVE' | 'NONE';

export interface StatCorrelation {
    statDefinitionId: string;
    statName: string;
    statType: StatType;
    unit?: string | null;
    overlapDays: number;
    correlation: number | null;
    strength: CorrelationStrength;
    direction: CorrelationDirection;
    meaningful: boolean;
    otherAverageWhenDriverHigher: number | null;
    otherAverageWhenDriverLower: number | null;
    insight: string;
}

export interface StatInsights {
    statDefinitionId: string;
    statName: string;
    from: string;
    to: string;
    recordedDays: number;
    correlations: StatCorrelation[];
}
