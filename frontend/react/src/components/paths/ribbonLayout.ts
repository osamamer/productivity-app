import { differenceInCalendarDays, parseISO } from 'date-fns';
import type { Checkpoint, Milestone } from '../../types/Path';

/** A project's checkpoints along one horizontal line, positions as shares (0 to 1) of its width. */
export interface Ribbon {
    start: string;
    end: string;
    todayX: number;
    targetX: number | null;
    /** Where recent pace would finish, drawn only when that is after the target date. */
    paceX: number | null;
    checkpoints: { checkpoint: Checkpoint; x: number }[];
    undated: Checkpoint[];
    /** How much of the planned time has passed: start to target date. Null without a target date. */
    plannedShare: number | null;
}

const day = (date: string) => parseISO(`${date}T12:00:00`);
const clamp = (value: number) => Math.max(0, Math.min(1, value));

function latest(dates: string[]): string {
    return dates.reduce((a, b) => (b > a ? b : a));
}

function earliest(dates: string[]): string {
    return dates.reduce((a, b) => (b < a ? b : a));
}

/** The line runs from when counting started (or today) to the furthest of target, checkpoints, pace and today. */
export function ribbonLayout(milestone: Milestone, today: string): Ribbon {
    const latePace = milestone.projectedOn && milestone.targetDate && milestone.projectedOn > milestone.targetDate
        ? milestone.projectedOn : null;
    const dated = milestone.checkpoints.filter(checkpoint => checkpoint.targetDate);
    const start = earliest([today, ...milestone.checkpoints.map(checkpoint => checkpoint.metric.countFrom)]);
    const endCandidates = [today, ...dated.map(checkpoint => checkpoint.targetDate as string)];
    if (milestone.targetDate) endCandidates.push(milestone.targetDate);
    if (latePace) endCandidates.push(latePace);
    const end = latest(endCandidates);
    const span = Math.max(1, differenceInCalendarDays(day(end), day(start)));
    const x = (date: string) => clamp(differenceInCalendarDays(day(date), day(start)) / span);
    const targetSpan = milestone.targetDate ? differenceInCalendarDays(day(milestone.targetDate), day(start)) : 0;
    return {
        start,
        end,
        todayX: x(today),
        targetX: milestone.targetDate ? x(milestone.targetDate) : null,
        paceX: latePace ? x(latePace) : null,
        checkpoints: dated.map(checkpoint => ({ checkpoint, x: x(checkpoint.targetDate as string) })),
        undated: milestone.checkpoints.filter(checkpoint => !checkpoint.targetDate),
        plannedShare: milestone.targetDate && targetSpan > 0
            ? clamp(differenceInCalendarDays(day(today), day(start)) / targetSpan)
            : null,
    };
}

const PLAN_TOLERANCE = 0.05;

/** "12% ahead of plan", "on plan", "8% behind plan"; null without a target date. */
export function planText(milestone: Milestone, ribbon: Ribbon): string | null {
    if (ribbon.plannedShare === null || milestone.done) return null;
    const difference = milestone.progress - ribbon.plannedShare;
    if (Math.abs(difference) < PLAN_TOLERANCE) return 'on plan';
    const percent = `${Math.round(Math.abs(difference) * 100)}%`;
    return difference > 0 ? `${percent} ahead of plan` : `${percent} behind plan`;
}

/** What recent pace says about finishing. */
export function paceText(milestone: Milestone, formatDate: (date: string) => string): string {
    if (milestone.done) return 'Done';
    if (milestone.checkpoints.length === 0) return 'Add checkpoints to see a pace';
    if (!milestone.projectedOn) return 'No recent progress to project from';
    const when = `At recent pace: ${formatDate(milestone.projectedOn)}`;
    if (!milestone.targetDate || milestone.projectedOn <= milestone.targetDate) return milestone.targetDate ? `${when}, in time` : when;
    const weeks = Math.round(differenceInCalendarDays(day(milestone.projectedOn), day(milestone.targetDate)) / 7);
    return `${when}, ${weeks} ${weeks === 1 ? 'week' : 'weeks'} after the target`;
}
