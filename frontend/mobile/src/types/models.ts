import type { Weekday } from '../../../shared/repeatRule';

export interface UserInfo {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  username: string;
}

export interface Task {
  taskId: string;
  calendarId: string;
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
  taskSeriesId: string | null;
  linkedStatDefinitionId?: string | null;
  seriesOccurrenceAt: string | null;
  /** The series' rule for an occurrence of a repeating task. */
  recurrenceFrequency?: TaskRecurrenceFrequency | null;
  skipped: boolean;
  statLinked?: boolean;
}

export type TaskRecurrenceFrequency = 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM';
export type TaskRecurrenceUnit = 'DAYS' | 'WEEKS' | 'MONTHS';

export interface TaskSeries {
  seriesId: string;
  calendarId: string;
  name: string;
  description: string | null;
  tag: string | null;
  importance: number;
  mentalThreadId: string | null;
  startDateTime: string;
  recurrenceFrequency: Exclude<TaskRecurrenceFrequency, 'NONE'>;
  recurrenceEndDate: string | null;
  recurrenceInterval: number | null;
  recurrenceUnit: TaskRecurrenceUnit | null;
  timeZone: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  statLinked?: boolean;
  recurrenceDaysOfWeek?: Weekday[];
  repeatSubtasks?: boolean;
}

export interface TaskInput {
  name: string;
  description: string;
  scheduledPerformDateTime: string | null;
  tag: string;
  importance: number;
  parentId?: string;
  mentalThreadId?: string;
  recurrenceFrequency?: Exclude<TaskRecurrenceFrequency, 'NONE'>;
  recurrenceEndDate?: string | null;
  recurrenceInterval?: number | null;
  recurrenceUnit?: TaskRecurrenceUnit | null;
  timeZone?: string;
  reminderMinutesBefore?: number | null;
  calendarId?: string;
}

export type CalendarColor = 'accent' | 'blue' | 'purple' | 'green' | 'orange' | 'red' | 'teal' | 'pink' | 'indigo';

export interface Calendar {
  id: string;
  name: string;
  color: CalendarColor;
  displayOrder: number;
  isDefault: boolean;
  visible: boolean;
}

export type CalendarInput = Pick<Calendar, 'name' | 'color'>;
export type CalendarUpdate = Partial<Pick<Calendar, 'name' | 'color' | 'displayOrder' | 'visible'>>;

export interface CalendarSource {
  id: string;
  calendarId: string;
  type: 'ICS_FILE' | 'ICS_URL';
  lastSyncedAt: string | null;
  lastError: string | null;
}

export interface TaskGroup {
  groupId: string;
  name: string;
  taskIds: string[];
  displayOrder: number;
  linkedToMentalThread?: boolean;
  isStatGroup?: boolean;
}

export interface TodayFocusSummary {
  date: string;
  totalFocusSeconds: number;
}

export interface Day {
  id: number;
  rating: number;
  plan: string;
  summary: string;
  localDate: string;
}

export type AttentionState = 'ACTING' | 'RUMINATING' | 'PLANNED' | 'PENDING';
export type MentalThreadStatus = 'OPEN' | 'CLOSED';
export type ClosureType = 'RESOLVED' | 'ACCEPTED' | 'RELEASED';

export interface MentalThread {
  id: string;
  title: string;
  description: string | null;
  status: MentalThreadStatus;
  attentionState: AttentionState;
  desiredResolution: string | null;
  closureType: ClosureType | null;
  resolutionSummary: string | null;
  openedAt: string;
  targetCloseDate: string | null;
  hardDeadlineDate: string | null;
  nextReviewDate: string | null;
  closedAt: string | null;
  currentMentalLoad: number;
  createdAt: string;
  updatedAt: string;
}

export interface MentalThreadInput {
  title: string;
  description: string | null;
  attentionState: AttentionState;
  desiredResolution: string | null;
  targetCloseDate: string | null;
  hardDeadlineDate: string | null;
  nextReviewDate: string | null;
  currentMentalLoad: number;
  loadReason: string | null;
}

export interface MentalThreadSummary {
  openThreadCount: number;
  totalLoad: number;
  highLoadCount: number;
  actingCount: number;
  ruminatingCount: number;
  plannedCount: number;
  pendingCount: number;
  capacityToday: number | null;
}

export type MentalStateGoal = 'LABOR' | 'LEISURE' | 'RECOVERY';

export const MENTAL_STATE_GOAL_LABELS: Record<MentalStateGoal, string> = {
  LABOR: 'Labor',
  LEISURE: 'Leisure',
  RECOVERY: 'Recovery',
};

export interface MentalStateSignals {
  energy: number;
  activation: number;
  stimulationHunger: number;
  clarity: number;
  valence: number;
  emotionalLoad: number;
}

export interface MentalStateRequest extends MentalStateSignals {
  goal: MentalStateGoal;
}

export interface MentalStateCheckIn {
  id: string;
  recordedAt: string;
  goal: MentalStateGoal;
  state: string;
  suggestedActions: string[];
}

export type StatType = 'NUMBER' | 'BOOLEAN' | 'RANGE' | 'TIME' | 'DURATION';
export type StatMorality = 'GOOD' | 'BAD' | 'NEUTRAL' | 'NICE_TO_HAVE' | 'NICE_TO_AVOID';
export type StatEntryStatus = 'RECORDED' | 'NOT_PLANNED';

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
  parentDefinitionId?: string | null;
  systemKey?: string;
  // Archived stats keep their history but are hidden where stats are logged.
  archived?: boolean;
  displayOrder: number;
  userId: string;
}

export interface StatGroup {
  groupId: string;
  name: string;
  statDefinitionIds: string[];
  displayOrder: number;
}

export interface StatEntry {
  id: string;
  statDefinitionId: string;
  statDefinition: StatDefinition;
  date: string;
  value: number;
  additionalValues?: Partial<Record<StatType, number>>;
  status?: StatEntryStatus;
  userId: string;
}

export interface StatSummary {
  checkInStreak: number;
  periodYesCount: number | null;
  booleanStreak: number | null;
  periodAverage: number | null;
  periodTotal: number | null;
  periodHighest?: number | null;
}

export interface NoteCategory {
  id: string;
  name: string;
  color: string;
  createdAt: string;
}

export interface Note {
  id: string;
  title: string;
  content: string;
  categoryId: string | null;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export type RecurrenceFrequency = 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM';
export type RecurrenceUnit = 'DAYS' | 'WEEKS' | 'MONTHS';
export type CalendarEventStatus = 'CONFIRMED' | 'TENTATIVE' | 'CANCELLED';

export interface CalendarEventOccurrenceOverride {
  occurrenceKey: string;
  status: CalendarEventStatus;
  deleted: boolean;
  startDate?: string | null;
  endDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
}

export interface CalendarEvent {
  id: string;
  calendarId: string;
  title: string;
  description: string;
  allDay: boolean;
  startDate: string | null;
  endDate: string | null;
  startTime: string | null;
  endTime: string | null;
  timeZone: string;
  status: CalendarEventStatus;
  recurrenceFrequency: RecurrenceFrequency;
  recurrenceEndDate: string | null;
  recurrenceInterval: number | null;
  recurrenceUnit: RecurrenceUnit | null;
  /** Only for a custom rule counted in weeks; Sunday first. */
  recurrenceDaysOfWeek?: Weekday[] | null;
  cancelledOccurrenceKeys?: string[];
  occurrenceOverrides?: CalendarEventOccurrenceOverride[];
  reminderMinutesBefore: number | null;
  occurrenceReminders?: { occurrenceKey: string; minutesBefore: number | null }[];
  createdAt: string;
  updatedAt: string;
  sourceId?: string | null;
  activityId?: string | null;
  taskId?: string | null;
}

export interface CalendarEventFutureDeletionResponse {
  eventDeleted: boolean;
  event: CalendarEvent | null;
}

export type CalendarEventInput = Omit<CalendarEvent, 'id' | 'createdAt' | 'updatedAt' | 'occurrenceReminders'> & {
  /** A new reminder for one date of a repeating event, or for all of them; saved after the event. */
  reminderChange?: { scope: 'EVENT' | 'SERIES'; occurrenceKey: string; minutesBefore: number | null };
};

export interface MeditationSession {
  id: string;
  running: boolean;
  active: boolean;
  totalSessionTime: string | number | [number, number] | null;
  startTime: string | null;
  expiresAt: string | null;
  lastUnpauseTime: string | null;
  lastPauseTime: string | null;
  endTime: string | null;
  moodBefore: number;
  moodAfter: number;
  numIntervalBells: number;
  intendedLength: number;
}

export type NotificationType =
  | 'CALENDAR_EVENT'
  | 'TASK_REMINDER'
  | 'MENTAL_STATE_CHECKUP'
  | 'POMODORO_FOCUS_ENDED'
  | 'POMODORO_BREAK_ENDED'
  | 'POMODORO_COMPLETED'
  | 'MEDITATION_COMPLETED';

export interface UserPreferences {
  showCompletedHomeTasks?: boolean | null;
  excludeTodayCompletedTasks?: boolean | null;
  homeDayEndHour: number;
  /** `HH:mm` a task gets when it is given a day but no time */
  defaultTaskTime?: string;
  autoDeleteLeftoverDailyTasks?: boolean;
  recordNoForMissedTasks?: boolean;
  includeUnloggedNumericDaysAsZero: boolean;
  checkupNotificationsEnabled: boolean;
  repeatCheckupNotificationsEnabled: boolean;
  checkupIntervalMinutes: number;
  checkupStartTime: string;
  checkupTimesPerDay: number;
  checkupTimeZone?: string;
}
