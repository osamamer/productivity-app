import { parseISO } from 'date-fns';
import type { Checkpoint, Milestone } from '../../types/Path';
import { BOTTOM_PAD, SOMEDAY_Y, type TimeScale, TODAY_Y, yOfDate } from './roadLayout';

export type MilestoneKind = 'active' | 'future' | 'someday' | 'done';

export interface MilestoneMark {
    milestone: Milestone;
    y: number;
    kind: MilestoneKind;
}

export interface CheckpointMark {
    checkpoint: Checkpoint;
    milestone: Milestone;
    y: number;
}

const SOMEDAY_SPACING = 42;
const SOMEDAY_TOP = 20;

function dateY(scale: TimeScale, date: string): number {
    return yOfDate(scale, parseISO(`${date}T12:00:00`));
}

function inRange(scale: TimeScale, y: number): boolean {
    return y >= SOMEDAY_Y && y <= scale.height - BOTTOM_PAD;
}

/** The milestone the road leads to now: the first open one in the path's order. */
export function activeMilestone(milestones: Milestone[]): Milestone | null {
    return milestones.find(milestone => !milestone.done) ?? null;
}

/**
 * Where each milestone's ring sits. Open dated ones at their date, undated ones stacked in the
 * Someday zone in their order, done ones on the past road on the day they were done. Rings that
 * would fall outside the drawn time range are left out.
 */
export function milestoneMarks(milestones: Milestone[], scale: TimeScale): MilestoneMark[] {
    const active = activeMilestone(milestones);
    const someday = milestones.filter(milestone => !milestone.done && !milestone.targetDate);
    const spacing = Math.min(SOMEDAY_SPACING, (SOMEDAY_Y - SOMEDAY_TOP) / Math.max(1, someday.length));
    const marks: MilestoneMark[] = [];
    milestones.forEach(milestone => {
        if (milestone.done) {
            if (!milestone.doneOn) return;
            const y = dateY(scale, milestone.doneOn);
            if (inRange(scale, y)) marks.push({ milestone, y, kind: 'done' });
            return;
        }
        if (!milestone.targetDate) {
            const place = someday.indexOf(milestone) + 1;
            marks.push({ milestone, y: SOMEDAY_Y - place * spacing + 6, kind: 'someday' });
            return;
        }
        const y = dateY(scale, milestone.targetDate);
        if (inRange(scale, y)) marks.push({ milestone, y, kind: milestone === active ? 'active' : 'future' });
    });
    return marks;
}

/** Ticks for the dated checkpoints of open milestones. */
export function checkpointMarks(milestones: Milestone[], scale: TimeScale): CheckpointMark[] {
    return milestones
        .filter(milestone => !milestone.done)
        .flatMap(milestone => milestone.checkpoints
            .filter(checkpoint => checkpoint.targetDate)
            .map(checkpoint => ({ checkpoint, milestone, y: dateY(scale, checkpoint.targetDate as string) })))
        .filter(mark => inRange(scale, mark.y));
}

/** Where the future road stops brightening: the active milestone's ring, or today without one. */
export function brightUntilY(marks: MilestoneMark[]): number {
    const active = marks.find(mark => mark.kind === 'active');
    return active && active.y < TODAY_Y ? active.y : TODAY_Y;
}

export interface PaceMark {
    key: string;
    y: number;
    /** Milestone marks are labelled on the road; checkpoint marks only on hover. */
    milestone: boolean;
    name: string;
    projectedOn: string;
}

function lateProjection(targetDate: string | null, projectedOn: string | null): projectedOn is string {
    return targetDate !== null && projectedOn !== null && projectedOn > targetDate;
}

/**
 * Where recent pace would reach open milestones, and the active milestone's checkpoints, when
 * that is later than their date. Projections beyond the drawn future are left out.
 */
export function paceMarks(milestones: Milestone[], scale: TimeScale): PaceMark[] {
    const active = activeMilestone(milestones);
    const marks: PaceMark[] = [];
    milestones.filter(milestone => !milestone.done).forEach(milestone => {
        if (lateProjection(milestone.targetDate, milestone.projectedOn)) {
            marks.push({ key: `m-${milestone.id}`, y: dateY(scale, milestone.projectedOn), milestone: true,
                name: milestone.name, projectedOn: milestone.projectedOn });
        }
        if (milestone !== active) return;
        milestone.checkpoints.forEach(checkpoint => {
            if (!checkpoint.reachedOn && lateProjection(checkpoint.targetDate, checkpoint.projectedOn)) {
                marks.push({ key: `c-${checkpoint.id}`, y: dateY(scale, checkpoint.projectedOn), milestone: false,
                    name: checkpoint.name, projectedOn: checkpoint.projectedOn });
            }
        });
    });
    return marks.filter(mark => inRange(scale, mark.y));
}

const RING_LABEL = { above: 16, below: 16 };
const TICK_LABEL_HEIGHT = 14;
const MAX_NUDGE = 18;

/**
 * Where each step label goes on the builder road, by checkpoint id: its tick's height, nudged
 * down to clear the step label above it, or null when it would sit on a destination's two-line
 * label (the destination already says where the road arrives) or would need a long nudge.
 */
export function stepLabelPlaces(ticks: { id: string; y: number }[], ringYs: number[]): Map<string, number | null> {
    const places = new Map<string, number | null>();
    let lastBottom = -Infinity;
    [...ticks].sort((a, b) => a.y - b.y).forEach(tick => {
        const onRing = ringYs.some(ringY => tick.y > ringY - RING_LABEL.above - TICK_LABEL_HEIGHT / 2 && tick.y < ringY + RING_LABEL.below + TICK_LABEL_HEIGHT / 2);
        if (onRing) return places.set(tick.id, null);
        const y = Math.max(tick.y, lastBottom + TICK_LABEL_HEIGHT);
        if (y - tick.y > MAX_NUDGE) return places.set(tick.id, null);
        places.set(tick.id, y);
        lastBottom = y;
    });
    return places;
}

const LABEL_CLEARANCE = 28;

/** Whether a label at this height would run into a ring's two-line label. */
export function nearRingLabel(y: number, ringYs: number[]): boolean {
    return ringYs.some(ringY => Math.abs(ringY - y) < LABEL_CLEARANCE);
}
