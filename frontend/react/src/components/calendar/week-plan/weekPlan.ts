import { addDays, addMinutes, format } from 'date-fns';
import type { Task } from '../../../types/Task';
import type { StatDefinition } from '../../../types/Stats';

/** A stat task placed at a local time, `yyyy-MM-ddTHH:mm`. */
export interface PlannedStat {
    statId: string;
    at: string;
}

export interface BusyBlock {
    id: string;
    title: string;
    start: Date;
    end: Date;
}

export const PLAN_DAY_START_HOUR = 6;
export const PLAN_DAY_END_HOUR = 24;
export const PLAN_SLOT_MINUTES = 30;
/** Stat tasks are points in time; the planner draws them as an hour so they can be seen and aimed at. */
export const PLANNED_BLOCK_MINUTES = 60;
// Tasks without an end are drawn as half an hour of busy time.
const POINT_TASK_MINUTES = 30;
// Preferred hours tried first when filling free time, then the rest of the waking day.
const FILL_PREFERRED_HOURS: [number, number] = [17, 21];
const FILL_ANY_HOURS: [number, number] = [7, 22];

export function planKey(date: Date): string {
    return format(date, "yyyy-MM-dd'T'HH:mm");
}

export function weekDays(weekStart: Date): Date[] {
    return Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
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

/**
 * The week's stat tasks the planner may move or remove: planned for that week, unfinished and
 * still to come, which are exactly the ones the server replaces when the plan is saved.
 */
export function editablePlan(tasks: Task[], stats: StatDefinition[], weekStart: Date, now: Date): PlannedStat[] {
    const statIds = new Set(stats.map(stat => stat.id));
    const weekStartKey = format(weekStart, 'yyyy-MM-dd');
    return tasks
        .filter(task => isPlannedFor(task, statIds, weekStartKey) && !task.completed && !task.skipped
            && new Date(task.scheduledPerformDateTime!) > now)
        .map(task => ({ statId: task.linkedStatDefinitionId!, at: task.scheduledPerformDateTime!.slice(0, 16) }))
        .sort((left, right) => left.at.localeCompare(right.at));
}

/** The week's stat tasks that stay as they are: done, past, or occurrences of a stat's repeating task. */
export function fixedPlan(tasks: Task[], stats: StatDefinition[], weekStart: Date, now: Date): PlannedStat[] {
    const statIds = new Set(stats.map(stat => stat.id));
    const statBySeries = new Map(stats.flatMap(stat => stat.recurringTaskSeriesId ? [[stat.recurringTaskSeriesId, stat.id] as const] : []));
    const weekStartKey = format(weekStart, 'yyyy-MM-dd');
    const weekEnd = addDays(weekStart, 7);
    return tasks.flatMap(task => {
        if (!task.scheduledPerformDateTime || task.skipped) return [];
        const at = new Date(task.scheduledPerformDateTime);
        if (at < weekStart || at >= weekEnd) return [];
        const seriesStat = task.taskSeriesId ? statBySeries.get(task.taskSeriesId) : undefined;
        if (seriesStat) return [{ statId: seriesStat, at: task.scheduledPerformDateTime.slice(0, 16) }];
        const fixed = isPlannedFor(task, statIds, weekStartKey) && (task.completed || at <= now);
        return fixed ? [{ statId: task.linkedStatDefinitionId!, at: task.scheduledPerformDateTime.slice(0, 16) }] : [];
    });
}

function sameItem(left: PlannedStat, right: PlannedStat): boolean {
    return left.statId === right.statId && left.at === right.at;
}

export function countChanges(original: PlannedStat[], draft: PlannedStat[]): number {
    const added = draft.filter(item => !original.some(other => sameItem(item, other))).length;
    const removed = original.filter(item => !draft.some(other => sameItem(item, other))).length;
    return added + removed;
}

/** What to send on save: every stat whose times changed, with its full list of times (possibly none). */
export function changedTimesByStat(original: PlannedStat[], draft: PlannedStat[]): Record<string, string[]> {
    const timesOf = (items: PlannedStat[], statId: string) => items
        .filter(item => item.statId === statId).map(item => item.at).sort();
    const statIds = new Set([...original, ...draft].map(item => item.statId));
    const changed: Record<string, string[]> = {};
    statIds.forEach(statId => {
        const before = timesOf(original, statId);
        const after = timesOf(draft, statId);
        if (before.join() !== after.join()) changed[statId] = after;
    });
    return changed;
}

function overlaps(start: Date, end: Date, blocks: BusyBlock[]): boolean {
    return blocks.some(block => block.start < end && block.end > start);
}

export function plannedBlocks(items: PlannedStat[]): BusyBlock[] {
    return items.map(item => {
        const start = new Date(item.at);
        return { id: `${item.statId}-${item.at}`, title: item.statId, start, end: addMinutes(start, PLANNED_BLOCK_MINUTES) };
    });
}

function firstFreeStart(day: Date, hours: [number, number], busy: BusyBlock[], now: Date): Date | null {
    for (let minutes = hours[0] * 60; minutes + PLANNED_BLOCK_MINUTES <= hours[1] * 60; minutes += PLAN_SLOT_MINUTES) {
        const start = addMinutes(day, minutes);
        if (start <= now) continue;
        if (!overlaps(start, addMinutes(start, PLANNED_BLOCK_MINUTES), busy)) return start;
    }
    return null;
}

/**
 * Places the stat once on every day of the week that does not have it yet, at the first free hour
 * of the evening, else of the waking day; days already past or with no free hour are skipped.
 */
export function fillFreeTime(statId: string, draft: PlannedStat[], fixed: PlannedStat[], busy: BusyBlock[],
                             weekStart: Date, now: Date): PlannedStat[] {
    const added: PlannedStat[] = [];
    const taken = [...busy, ...plannedBlocks([...draft, ...fixed])];
    weekDays(weekStart).forEach(day => {
        const dayKey = format(day, 'yyyy-MM-dd');
        if ([...draft, ...fixed].some(item => item.statId === statId && item.at.startsWith(dayKey))) return;
        const start = firstFreeStart(day, FILL_PREFERRED_HOURS, taken, now) ?? firstFreeStart(day, FILL_ANY_HOURS, taken, now);
        if (!start) return;
        const item = { statId, at: planKey(start) };
        added.push(item);
        taken.push(...plannedBlocks([item]));
    });
    return [...draft, ...added];
}

/** Timed events and tasks of the week as busy time; all-day items and stat tasks are left out. */
export interface CalendarItem {
    id?: string;
    title?: string;
    start?: unknown;
    end?: unknown;
    allDay?: boolean;
}

function toDate(value: unknown): Date | null {
    if (value instanceof Date) return value;
    if (typeof value === 'string' || typeof value === 'number') {
        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? null : date;
    }
    return null;
}

export function busyBlocks(items: CalendarItem[], weekStart: Date, skipIds: Set<string>): BusyBlock[] {
    const weekEnd = addDays(weekStart, 7);
    return items.flatMap(item => {
        if (item.allDay || (item.id && skipIds.has(item.id))) return [];
        const start = toDate(item.start);
        if (!start || start < weekStart || start >= weekEnd) return [];
        const end = toDate(item.end) ?? addMinutes(start, POINT_TASK_MINUTES);
        return [{ id: item.id ?? planKey(start), title: item.title ?? '', start, end: end > start ? end : addMinutes(start, POINT_TASK_MINUTES) }];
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
