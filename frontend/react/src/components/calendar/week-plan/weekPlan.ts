import { addDays, addMinutes, differenceInCalendarDays, format, startOfDay } from 'date-fns';
import type { Task } from '../../../types/Task';
import type { StatDefinition } from '../../../types/Stats';

/** A stat task placed at a local time, `yyyy-MM-ddTHH:mm`, lasting `duration` minutes. */
export interface PlannedStat {
    statId: string;
    at: string;
    duration: number;
}

/** A planned stat the planner can change; `id` follows it through moves and resizes. */
export interface DraftStat extends PlannedStat {
    id: string;
}

/** Why a stat already in the week cannot be changed here. */
export type FixedReason = 'done' | 'past' | 'repeat';

export interface FixedStat extends PlannedStat {
    reason: FixedReason;
}

export interface BusyBlock {
    id: string;
    title: string;
    start: Date;
    end: Date;
    /** The calendar item the block was drawn from, for opening or moving it. */
    item?: CalendarItem;
}

export const PLAN_DAY_START_HOUR = 6;
export const PLAN_DAY_END_HOUR = 24;
/** Placing, moving and resizing snap to this many minutes. */
export const PLAN_SLOT_MINUTES = 15;
export const DEFAULT_PLAN_DURATION = 60;
export const MIN_PLAN_DURATION = 15;
export const MAX_PLAN_DURATION = 12 * 60;
export const DURATION_CHOICES = [15, 30, 45, 60, 90, 120, 180];
// Tasks without an end are drawn as half an hour of busy time.
const POINT_TASK_MINUTES = 30;
// Preferred hours tried first when filling free time, then the rest of the waking day.
const FILL_PREFERRED_HOURS: [number, number] = [17, 21];
const FILL_ANY_HOURS: [number, number] = [7, 22];
const STAT_COLORS = ['#22c55e', '#3b82f6', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6', '#ef4444', '#84cc16', '#06b6d4', '#f97316'];

export function planKey(date: Date): string {
    return format(date, "yyyy-MM-dd'T'HH:mm");
}

export function weekDays(weekStart: Date): Date[] {
    return Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
}

export function formatDuration(minutes: number): string {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    if (hours === 0) return `${rest}m`;
    return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

/** A stat's colour comes from its id, so it stays the same when other stats come and go. */
export function statColor(statId: string): string {
    let hash = 0;
    for (let index = 0; index < statId.length; index += 1) hash = (hash * 31 + statId.charCodeAt(index)) | 0;
    return STAT_COLORS[Math.abs(hash) % STAT_COLORS.length];
}

/** Stats the week can be planned with: the user's own true/false stats, not archived or secret. */
export function plannableStats(definitions: StatDefinition[]): StatDefinition[] {
    return definitions.filter(definition => definition.type === 'BOOLEAN' && !definition.systemKey
        && !definition.archived && !definition.secret && !definition.parentDefinitionId);
}

function isPlannedFor(task: Task, statIds: Set<string>, weekStartKey: string): boolean {
    return Boolean(task.linkedStatDefinitionId && statIds.has(task.linkedStatDefinitionId)
        && task.statScheduleWeekStart === weekStartKey && task.scheduledPerformDateTime);
}

function durationOf(task: Task): number {
    return task.plannedDurationMinutes ?? DEFAULT_PLAN_DURATION;
}

/**
 * The week's stat tasks the planner may move or remove: planned for that week, unfinished and
 * still to come, which are exactly the ones the server replaces when the plan is saved.
 */
export function editablePlan(tasks: Task[], stats: StatDefinition[], weekStart: Date, now: Date): DraftStat[] {
    const statIds = new Set(stats.map(stat => stat.id));
    const weekStartKey = format(weekStart, 'yyyy-MM-dd');
    return tasks
        .filter(task => isPlannedFor(task, statIds, weekStartKey) && !task.completed && !task.skipped
            && new Date(task.scheduledPerformDateTime!) > now)
        .map(task => ({
            id: task.taskId,
            statId: task.linkedStatDefinitionId!,
            at: task.scheduledPerformDateTime!.slice(0, 16),
            duration: durationOf(task),
        }))
        .sort((left, right) => left.at.localeCompare(right.at));
}

/** The week's stat tasks that stay as they are: done, past, or occurrences of a stat's repeating task. */
export function fixedPlan(tasks: Task[], stats: StatDefinition[], weekStart: Date, now: Date): FixedStat[] {
    const statIds = new Set(stats.map(stat => stat.id));
    const statBySeries = new Map(stats.flatMap(stat => stat.recurringTaskSeriesId ? [[stat.recurringTaskSeriesId, stat.id] as const] : []));
    const weekStartKey = format(weekStart, 'yyyy-MM-dd');
    const weekEnd = addDays(weekStart, 7);
    return tasks.flatMap((task): FixedStat[] => {
        if (!task.scheduledPerformDateTime || task.skipped) return [];
        const at = new Date(task.scheduledPerformDateTime);
        if (at < weekStart || at >= weekEnd) return [];
        const key = task.scheduledPerformDateTime.slice(0, 16);
        const seriesStat = task.taskSeriesId ? statBySeries.get(task.taskSeriesId) : undefined;
        if (seriesStat) {
            return [{ statId: seriesStat, at: key, duration: durationOf(task), reason: task.completed ? 'done' : 'repeat' }];
        }
        if (!isPlannedFor(task, statIds, weekStartKey) || !(task.completed || at <= now)) return [];
        return [{ statId: task.linkedStatDefinitionId!, at: key, duration: durationOf(task), reason: task.completed ? 'done' : 'past' }];
    });
}

function sameSpot(left: PlannedStat, right: PlannedStat): boolean {
    return left.at === right.at && left.duration === right.duration;
}

/** Placed, removed, moved and resized stats each count once. */
export function countChanges(original: DraftStat[], draft: DraftStat[]): number {
    const before = new Map(original.map(item => [item.id, item]));
    const after = new Map(draft.map(item => [item.id, item]));
    let changes = 0;
    after.forEach((item, id) => {
        const was = before.get(id);
        if (!was || !sameSpot(was, item)) changes += 1;
    });
    before.forEach((_, id) => { if (!after.has(id)) changes += 1; });
    return changes;
}

export interface PlannedItemPayload {
    at: string;
    durationMinutes: number;
}

/** What to send on save: every stat whose plan changed, with its full list of times (possibly none). */
export function changedItemsByStat(original: PlannedStat[], draft: PlannedStat[]): Record<string, PlannedItemPayload[]> {
    const itemsOf = (items: PlannedStat[], statId: string) => items
        .filter(item => item.statId === statId)
        .map(item => ({ at: item.at, durationMinutes: item.duration }))
        .sort((left, right) => left.at.localeCompare(right.at) || left.durationMinutes - right.durationMinutes);
    const signature = (items: PlannedItemPayload[]) => items.map(item => `${item.at}|${item.durationMinutes}`).join();
    const statIds = new Set([...original, ...draft].map(item => item.statId));
    const changed: Record<string, PlannedItemPayload[]> = {};
    statIds.forEach(statId => {
        const after = itemsOf(draft, statId);
        if (signature(itemsOf(original, statId)) !== signature(after)) changed[statId] = after;
    });
    return changed;
}

export function plannedBlock(item: PlannedStat, title = item.statId): BusyBlock {
    const start = new Date(item.at);
    return { id: `${item.statId}-${item.at}`, title, start, end: addMinutes(start, item.duration) };
}

/** Titles of the blocks a span would overlap, nearest first. */
export function overlapping(start: Date, end: Date, blocks: BusyBlock[]): string[] {
    return blocks
        .filter(block => block.start < end && block.end > start)
        .sort((left, right) => left.start.getTime() - right.start.getTime())
        .map(block => block.title);
}

function firstFreeStart(day: Date, hours: [number, number], duration: number, busy: BusyBlock[], now: Date): Date | null {
    for (let minutes = hours[0] * 60; minutes + duration <= hours[1] * 60; minutes += 30) {
        const start = addMinutes(day, minutes);
        if (start <= now) continue;
        if (overlapping(start, addMinutes(start, duration), busy).length === 0) return start;
    }
    return null;
}

/**
 * Places the stat once on every day of the week that does not have it yet, at the first free
 * half hour of the evening, else of the waking day; days already past or with no room are skipped.
 */
export function fillFreeTime(statId: string, duration: number, draft: DraftStat[], fixed: FixedStat[],
                             busy: BusyBlock[], weekStart: Date, now: Date, newId: () => string): DraftStat[] {
    const added: DraftStat[] = [];
    const taken = [...busy, ...[...draft, ...fixed].map(item => plannedBlock(item))];
    weekDays(weekStart).forEach(day => {
        const dayKey = format(day, 'yyyy-MM-dd');
        if ([...draft, ...fixed].some(item => item.statId === statId && item.at.startsWith(dayKey))) return;
        const start = firstFreeStart(day, FILL_PREFERRED_HOURS, duration, taken, now)
            ?? firstFreeStart(day, FILL_ANY_HOURS, duration, taken, now);
        if (!start) return;
        const item = { id: newId(), statId, at: planKey(start), duration };
        added.push(item);
        taken.push(plannedBlock(item));
    });
    return [...draft, ...added];
}

export interface CalendarItem {
    id?: string;
    title?: string;
    start?: unknown;
    end?: unknown;
    allDay?: boolean;
    /** False for items that cannot be changed here, such as imported events. */
    editable?: boolean;
    extendedProps?: {
        eventType?: string;
        taskId?: string;
        /** Set on a task that may be done on any of several days. */
        windowLength?: number;
        calendarEventId?: string;
        calendarEventOccurrenceKey?: string;
        plannedKind?: string | null;
    };
}

/** Own timed calendar events (chunks and planned focus included) can be dragged and stretched. */
export function isMovableEvent(item: CalendarItem | undefined): item is CalendarItem {
    return Boolean(item && !item.allDay && item.editable !== false && item.extendedProps?.eventType === 'calendarEvent'
        && item.extendedProps.calendarEventId && item.extendedProps.calendarEventOccurrenceKey);
}

/**
 * The span drawn by pressing on free time at slot `from` and letting go at slot `to` (minutes into
 * the grid, either order), snapped to whole slots; a press without a drag gives `clickMinutes`.
 */
export function sketchedSpan(from: number, to: number, dragged: boolean, gridMinutes: number,
                             clickMinutes = DEFAULT_PLAN_DURATION): { minutes: number; duration: number } {
    if (!dragged) {
        const minutes = Math.min(from, gridMinutes - clickMinutes);
        return { minutes: Math.max(0, minutes), duration: Math.min(clickMinutes, gridMinutes) };
    }
    const low = Math.min(from, to);
    const high = Math.min(gridMinutes, Math.max(from, to) + PLAN_SLOT_MINUTES);
    return { minutes: low, duration: Math.max(PLAN_SLOT_MINUTES, high - low) };
}

function toDate(value: unknown): Date | null {
    if (value instanceof Date) return value;
    if (typeof value === 'string' || typeof value === 'number') {
        const date = new Date(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value);
        return Number.isNaN(date.getTime()) ? null : date;
    }
    return null;
}

/** Timed events and tasks of the week as busy time; all-day items, ranged tasks and stat tasks are left out. */
export function busyBlocks(items: CalendarItem[], weekStart: Date, skipIds: Set<string>): BusyBlock[] {
    const weekEnd = addDays(weekStart, 7);
    return items.flatMap(item => {
        if (item.allDay || item.extendedProps?.windowLength || (item.id && skipIds.has(item.id))) return [];
        const start = toDate(item.start);
        if (!start || start < weekStart || start >= weekEnd) return [];
        const end = toDate(item.end) ?? addMinutes(start, POINT_TASK_MINUTES);
        return [{ id: item.id ?? planKey(start), title: item.title ?? '', start, end: end > start ? end : addMinutes(start, POINT_TASK_MINUTES), item }];
    });
}

export interface AllDayItem {
    id: string;
    title: string;
    /** Day indexes (0–6) of the planned week the item covers. */
    days: number[];
}

/** The week's all-day calendar events, so days taken up by travel or holidays don't look free. */
export function allDayEvents(items: CalendarItem[], weekStart: Date): AllDayItem[] {
    return items.flatMap(item => {
        if (!item.allDay || item.extendedProps?.eventType !== 'calendarEvent') return [];
        const start = toDate(item.start);
        if (!start) return [];
        const end = toDate(item.end) ?? addDays(startOfDay(start), 1);
        const first = Math.max(0, differenceInCalendarDays(start, weekStart));
        const last = Math.min(6, differenceInCalendarDays(end > start ? addMinutes(end, -1) : start, weekStart));
        if (last < 0 || first > 6 || last < first) return [];
        return [{ id: item.id ?? planKey(start), title: item.title ?? '', days: Array.from({ length: last - first + 1 }, (_, index) => first + index) }];
    });
}

export interface PlacedBlock<T extends BusyBlock> {
    block: T;
    lane: number;
    lanes: number;
}

/** Side-by-side lanes for one day's overlapping blocks, like a calendar's day column. */
export function layoutLanes<T extends BusyBlock>(blocks: T[]): PlacedBlock<T>[] {
    const sorted = [...blocks].sort((left, right) => left.start.getTime() - right.start.getTime()
        || right.end.getTime() - left.end.getTime());
    const placed: PlacedBlock<T>[] = [];
    let cluster: PlacedBlock<T>[] = [];
    let clusterEnd = 0;
    const closeCluster = () => {
        const lanes = Math.max(1, ...cluster.map(item => item.lane + 1));
        cluster.forEach(item => { item.lanes = lanes; });
        cluster = [];
    };
    sorted.forEach(block => {
        if (cluster.length && block.start.getTime() >= clusterEnd) closeCluster();
        const laneEnds = new Map<number, number>();
        cluster.forEach(item => laneEnds.set(item.lane, Math.max(laneEnds.get(item.lane) ?? 0, item.block.end.getTime())));
        let lane = 0;
        while ((laneEnds.get(lane) ?? 0) > block.start.getTime()) lane += 1;
        const item = { block, lane, lanes: 1 };
        cluster.push(item);
        placed.push(item);
        clusterEnd = Math.max(clusterEnd, block.end.getTime());
    });
    closeCluster();
    return placed;
}
