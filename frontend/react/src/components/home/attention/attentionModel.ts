import { differenceInCalendarDays, parseISO } from 'date-fns';
import type { MentalThread } from '../../../types/MentalThread';
import type { PostponedTask } from '../../../types/Nudge';
import type { Task } from '../../../types/Task';
import { taskWindow } from '../../../../../shared/taskWindow.ts';

/** Matches the red checkbox of a task (importance above 7). */
export const HIGH_IMPORTANCE = 7;
/** Matches the orange checkbox (importance above 4). */
export const MEDIUM_IMPORTANCE = 4;
export const DUE_SOON_MINUTES = 60;
export const THREAD_DEADLINE_DAYS = 3;
export const HEAVY_THREAD_LOAD = 7;
export const STALE_THREAD_DAYS = 14;

export type ThreadReason = 'deadline' | 'review' | 'heavy' | 'stale';

export type AttentionItem =
    | { kind: 'overdue'; id: string; score: number; task: Task; daysLate: number }
    | { kind: 'dueSoon'; id: string; score: number; task: Task; minutesLeft: number }
    | { kind: 'postponed'; id: string; score: number; taskId: string; name: string; times: number }
    | { kind: 'thread'; id: string; score: number; thread: MentalThread; reason: ThreadReason; daysLeft: number | null };

export type AttentionInput = {
    now: Date;
    /** `yyyy-MM-dd` of the day Home shows. */
    homeDayKey: string;
    /** Open main tasks planned for earlier days. */
    olderTasks: Task[];
    /** Main tasks planned for the day Home shows. */
    todayTasks: Task[];
    /** One-off tasks moved to a later day many times (from the nudges state). */
    postponed: PostponedTask[];
    threads: MentalThread[];
    /** Tasks another card already speaks about today, such as a nudge. */
    skipTaskIds?: ReadonlySet<string>;
    /** Items hidden for today. */
    dismissed?: ReadonlySet<string>;
};

export const taskItemId = (taskId: string) => `task:${taskId}`;
export const threadItemId = (threadId: string) => `thread:${threadId}`;

const day = (value: string) => parseISO(value.slice(0, 10));
const lateBonus = (days: number) => Math.min(days, 7);

function overdueItems({ olderTasks, homeDayKey }: AttentionInput): AttentionItem[] {
    return olderTasks
        .filter(task => !task.completed && !task.skipped && !task.parentId && task.scheduledPerformDateTime
            && task.importance > MEDIUM_IMPORTANCE)
        .map(task => {
            const lastDay = taskWindow(task)?.end ?? (task.scheduledPerformDateTime as string);
            const daysLate = Math.max(1, differenceInCalendarDays(day(homeDayKey), day(lastDay)));
            const base = task.importance > HIGH_IMPORTANCE ? 100 : 65;
            return { kind: 'overdue', id: taskItemId(task.taskId), score: base + lateBonus(daysLate), task, daysLate };
        });
}

function hasTime(schedule: string): boolean {
    const time = schedule.slice(11, 16);
    return time.length === 5 && time !== '00:00';
}

/** A task made less than the due-soon window before it starts was just put there, so it is no news. */
function createdWhenAlreadySoon(task: Task, schedule: string): boolean {
    if (!task.creationDateTime) return false;
    const leadMinutes = (parseISO(schedule).getTime() - parseISO(task.creationDateTime).getTime()) / 60_000;
    return leadMinutes <= DUE_SOON_MINUTES;
}

function dueSoonItems({ todayTasks, now }: AttentionInput): AttentionItem[] {
    return todayTasks.flatMap(task => {
        const schedule = task.scheduledPerformDateTime;
        if (task.completed || task.skipped || task.parentId || !schedule || !hasTime(schedule)) return [];
        const minutesLeft = Math.round((parseISO(schedule).getTime() - now.getTime()) / 60_000);
        if (minutesLeft < 0 || minutesLeft > DUE_SOON_MINUTES || createdWhenAlreadySoon(task, schedule)) return [];
        const score = 80 + (task.importance > HIGH_IMPORTANCE ? 5 : 0);
        return [{ kind: 'dueSoon', id: taskItemId(task.taskId), score, task, minutesLeft } as const];
    });
}

function postponedItems({ postponed }: AttentionInput): AttentionItem[] {
    return postponed.map(task => ({
        kind: 'postponed', id: taskItemId(task.taskId), score: 50 + Math.min(task.times, 10),
        taskId: task.taskId, name: task.name, times: task.times,
    }));
}

/** The strongest reason a thread wants a look, if it has one. */
function threadReason(thread: MentalThread, homeDayKey: string, now: Date): { reason: ThreadReason; score: number; daysLeft: number | null } | null {
    const today = day(homeDayKey);
    if (thread.hardDeadlineDate) {
        const daysLeft = differenceInCalendarDays(day(thread.hardDeadlineDate), today);
        if (daysLeft <= THREAD_DEADLINE_DAYS) return { reason: 'deadline', score: 85 - Math.max(daysLeft, 0), daysLeft };
    }
    if (thread.nextReviewDate && thread.nextReviewDate.slice(0, 10) <= homeDayKey) return { reason: 'review', score: 75, daysLeft: null };
    if (thread.currentMentalLoad >= HEAVY_THREAD_LOAD) return { reason: 'heavy', score: 60, daysLeft: null };
    if (differenceInCalendarDays(now, parseISO(thread.updatedAt)) >= STALE_THREAD_DAYS) return { reason: 'stale', score: 45, daysLeft: null };
    return null;
}

function threadItems({ threads, homeDayKey, now }: AttentionInput): AttentionItem[] {
    return threads.flatMap(thread => {
        if (thread.status !== 'OPEN') return [];
        const found = threadReason(thread, homeDayKey, now);
        return found ? [{ kind: 'thread', id: threadItemId(thread.id), thread, ...found } as const] : [];
    });
}

const subjectTaskId = (item: AttentionItem): string | null =>
    item.kind === 'postponed' ? item.taskId : item.kind === 'thread' ? null : item.task.taskId;

/**
 * What Home could draw attention to, most worth it first: important tasks left from earlier days,
 * mental threads with a near deadline or due for review, tasks starting within the hour, heavy or
 * long untouched threads, and tasks that keep being moved. Each task or thread appears once, for its
 * strongest reason; hidden items and tasks other cards speak about are left out.
 */
export function homeAttention(input: AttentionInput): AttentionItem[] {
    const best = new Map<string, AttentionItem>();
    [...overdueItems(input), ...dueSoonItems(input), ...threadItems(input), ...postponedItems(input)].forEach(item => {
        const taskId = subjectTaskId(item);
        if (input.dismissed?.has(item.id) || (taskId && input.skipTaskIds?.has(taskId))) return;
        const current = best.get(item.id);
        if (!current || item.score > current.score) best.set(item.id, item);
    });
    return [...best.values()].sort((first, second) => second.score - first.score || first.id.localeCompare(second.id));
}

/**
 * The order to show items in: unpassed ones by rank, then the ones passed over with "next", oldest
 * pass first, so "next" goes round all of them.
 */
export function attentionQueue(items: AttentionItem[], passed: readonly string[]): AttentionItem[] {
    const passedSet = new Set(passed);
    const byId = new Map(items.map(item => [item.id, item] as const));
    return [
        ...items.filter(item => !passedSet.has(item.id)),
        ...passed.flatMap(id => byId.get(id) ?? []),
    ];
}
