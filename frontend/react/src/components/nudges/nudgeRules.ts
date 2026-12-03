import type { UsageSegment } from '../../services/desktop';
import type { NudgeKind, NudgeState } from '../../types/Nudge';
import type { PathRoad, PathsOverview } from '../../types/Path';
import type { Task } from '../../types/Task';

// Plain rules, no guessing: each nudge has one condition a person could check themselves.

const MINUTE = 60_000;
const FIRST_HOUR = 9;
const LAST_HOUR = 22;
const MINUTES_BETWEEN_NUDGES = 60;
const FOR_ME_FROM_HOUR = 15;
const DRIFT_PLAN_AGE = { min: 20, max: 120 };
export const DRIFT_WINDOW_MINUTES = 40;
const DRIFT_MINUTES = 30;
const DRIFT_STILL_GOING_MINUTES = 3;
const DAYS_PER_WEEK = 7;

export interface NudgeFacts {
    now: Date;
    state: NudgeState;
    todayTasks: Task[];
    paths: PathsOverview | null;
    // Time in the apps the person named, over the last DRIFT_WINDOW_MINUTES; empty off the desktop.
    driftSegments: UsageSegment[];
}

export interface DueNudge {
    kind: NudgeKind;
    subject: string;
}

function isOpen(task: Task): boolean {
    return !task.completed && !task.skipped;
}

/** Whether any nudge may appear now, before looking at what it would say. */
export function canNudge(state: NudgeState, now: Date): boolean {
    const hour = now.getHours();
    if (!state.preference.enabled || hour < FIRST_HOUR || hour >= LAST_HOUR) return false;
    const today = state.recent.filter(nudge => nudge.date === state.date);
    if (today.length >= state.preference.dailyLimit) return false;
    return today.every(nudge => now.getTime() - Date.parse(nudge.createdAt) >= MINUTES_BETWEEN_NUDGES * MINUTE);
}

function forMe({ now, state, todayTasks }: NudgeFacts): string | null {
    const taskId = state.morning?.taskId;
    if (!taskId || now.getHours() < FOR_ME_FROM_HOUR) return null;
    return todayTasks.some(task => task.taskId === taskId && isOpen(task)) ? taskId : null;
}

/** A task planned for a time that passed 20 minutes to 2 hours ago, when a named app took most of the last 40. */
function drift({ now, todayTasks, driftSegments }: NudgeFacts): string | null {
    const until = now.getTime();
    const from = until - DRIFT_WINDOW_MINUTES * MINUTE;
    const spent = driftSegments.reduce(
        (sum, segment) => sum + Math.max(0, Math.min(segment.end, until) - Math.max(segment.start, from)), 0);
    const lastUse = Math.max(0, ...driftSegments.map(segment => segment.end));
    if (spent < DRIFT_MINUTES * MINUTE || until - lastUse > DRIFT_STILL_GOING_MINUTES * MINUTE) return null;
    const late = todayTasks.filter(task => {
        // Midnight means the task has a date but no time.
        if (!isOpen(task) || !task.scheduledPerformDateTime || task.scheduledPerformDateTime.slice(11, 16) === '00:00') return false;
        const age = (until - new Date(task.scheduledPerformDateTime).getTime()) / MINUTE;
        return age >= DRIFT_PLAN_AGE.min && age <= DRIFT_PLAN_AGE.max;
    });
    late.sort((a, b) => (b.scheduledPerformDateTime ?? '').localeCompare(a.scheduledPerformDateTime ?? ''));
    return late[0]?.taskId ?? null;
}

export interface PathGap {
    inputIndex: number;
    remaining: number;
    // Including today.
    daysLeft: number;
}

/**
 * How far a path is behind, if this week can still be saved. Only "so many times a week" inputs:
 * for totals and averages, what is left does not turn into sessions.
 */
export function pathGap(road: PathRoad): PathGap | null {
    const week = road.weeks[road.weeks.length - 1];
    if (!week || road.path.paused) return null;
    const daysLeft = DAYS_PER_WEEK - week.elapsedDays + 1;
    // From Wednesday, when a gap says something, to Friday, when tomorrow is still this week.
    if (week.elapsedDays < 4 || week.elapsedDays > 6) return null;
    const inputIndex = road.path.signal.inputs.findIndex((input, index) => {
        if (input.scoring !== 'TIMES' || input.direction !== 'MORE_IS_BETTER' || !input.statName) return false;
        const achieved = week.inputs[index]?.achieved ?? 0;
        const remaining = input.target - achieved;
        return remaining > 0 && remaining <= daysLeft
            && achieved < input.target * (week.elapsedDays - 1) / DAYS_PER_WEEK;
    });
    if (inputIndex < 0) return null;
    const remaining = road.path.signal.inputs[inputIndex].target - (week.inputs[inputIndex]?.achieved ?? 0);
    return { inputIndex, remaining, daysLeft };
}

function path({ state, paths }: NudgeFacts): string | null {
    const road = paths?.paths.find(candidate => {
        const weekStart = candidate.weeks[candidate.weeks.length - 1]?.weekStart;
        const asked = state.recent.some(nudge => nudge.kind === 'PATH' && nudge.subject === candidate.path.id
            && weekStart !== undefined && nudge.date >= weekStart);
        return !asked && pathGap(candidate) !== null;
    });
    return road?.path.id ?? null;
}

function postponed({ state }: NudgeFacts): string | null {
    // `recent` covers two weeks, so a task comes up at most that often.
    return state.postponedTasks.find(task => !state.recent.some(
        nudge => nudge.kind === 'POSTPONED' && nudge.subject === task.taskId,
    ))?.taskId ?? null;
}

/** The one nudge to show now, most time-bound first, or null. */
export function dueNudge(facts: NudgeFacts): DueNudge | null {
    const { state, now } = facts;
    if (!canNudge(state, now)) return null;
    const rules: [NudgeKind, boolean, (facts: NudgeFacts) => string | null][] = [
        ['DRIFT', state.preference.drift, drift],
        ['FOR_ME', state.preference.forMe, forMe],
        ['PATH', state.preference.path, path],
        ['POSTPONED', state.preference.postponed, postponed],
    ];
    for (const [kind, on, rule] of rules) {
        const shownToday = state.recent.some(nudge => nudge.kind === kind && nudge.date === state.date);
        const subject = on && !shownToday ? rule(facts) : null;
        if (subject) return { kind, subject };
    }
    return null;
}
