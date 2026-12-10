/**
 * A hanging string as a chain of points (Verlet integration): the top point is pinned, the rest fall
 * under gravity, get nudged by a soft breeze and the pointer, and are pulled back when stretched past their spacing.
 * Pure apart from mutating the rope it is given, so it can be stepped in tests.
 */

export type RopePoint = { x: number; y: number; px: number; py: number };

export type Rope = {
    anchorX: number;
    anchorY: number;
    points: RopePoint[];
    /** Current length; eases toward `targetLength`, which is how a rope reels in and drops. */
    length: number;
    targetLength: number;
    /** Phase of this rope's breeze, so ropes do not sway together. */
    phase: number;
    /** 1 for the lightest string; heavier ones are moved less by the breeze and the pointer. */
    heaviness: number;
};

export const ROPE_POINTS = 16;
const GRAVITY = 900;
const DAMPING = 0.97;
const ITERATIONS = 14;
const REEL_RATE = 7;

export function createRope(anchorX: number, anchorY: number, length: number, phase: number, heaviness = 1): Rope {
    const points = Array.from({ length: ROPE_POINTS }, (_, i) => {
        const y = anchorY + (length * i) / (ROPE_POINTS - 1);
        return { x: anchorX, y, px: anchorX, py: y };
    });
    return { anchorX, anchorY, points, length, targetLength: length, phase, heaviness };
}

/** Sideways breeze at time `t` seconds: slow, uneven, never the same twice in a short while. */
export function breeze(t: number, phase: number): number {
    return Math.sin(t * 0.55 + phase) * 0.6 + Math.sin(t * 1.37 + phase * 2.3) * 0.3 + Math.sin(t * 2.9 + phase * 0.7) * 0.1;
}

export type StepForces = {
    /** Seconds since start. */
    time: number;
    /** Breeze strength in px/s²; 0 keeps the rope still. */
    wind: number;
    pointer?: { x: number; y: number; vx: number; vy: number } | null;
};

const POINTER_RADIUS = 28;
const POINTER_PUSH = 0.28;

/** Advances the rope by `dt` seconds. */
export function stepRope(rope: Rope, dt: number, forces: StepForces): void {
    rope.length += (rope.targetLength - rope.length) * Math.min(1, REEL_RATE * dt);
    const segment = rope.length / (ROPE_POINTS - 1);
    const gust = breeze(forces.time, rope.phase) * forces.wind / rope.heaviness;

    for (let i = 1; i < rope.points.length; i++) {
        const point = rope.points[i];
        const reach = i / (rope.points.length - 1);
        const vx = (point.x - point.px) * DAMPING;
        const vy = (point.y - point.py) * DAMPING;
        point.px = point.x;
        point.py = point.y;
        point.x += vx + gust * reach * dt * dt;
        point.y += vy + GRAVITY * dt * dt;
        if (forces.pointer) push(point, forces.pointer, dt / rope.heaviness);
    }

    for (let iteration = 0; iteration < ITERATIONS; iteration++) {
        const top = rope.points[0];
        top.x = top.px = rope.anchorX;
        top.y = top.py = rope.anchorY;
        for (let i = 1; i < rope.points.length; i++) {
            const a = rope.points[i - 1];
            const b = rope.points[i];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const distance = Math.hypot(dx, dy) || 0.0001;
            // A string pulls when stretched but goes slack when squeezed, which is also how it falls loose.
            if (distance <= segment) continue;
            const correction = (distance - segment) / distance;
            if (i === 1) {
                b.x -= dx * correction;
                b.y -= dy * correction;
            } else {
                a.x += dx * correction * 0.5;
                a.y += dy * correction * 0.5;
                b.x -= dx * correction * 0.5;
                b.y -= dy * correction * 0.5;
            }
        }
    }
}

/**
 * Lets the string lag behind when the page around it moves sideways by `dx` (the side drawer opening,
 * for one). Every free point keeps part of its place on screen, the same amount all the way down, so
 * the top is pulled along first and the bend runs down the string, as when the pointer brushes it.
 * The further the free end already trails, the less a move in the same direction adds, so a long
 * move ends in a sway of about `MAX_SWAY` instead of a whip; nothing is clamped, so the swing carries on.
 */
export function shiftAnchor(rope: Rope, dx: number): void {
    const trail = rope.points[rope.points.length - 1].x - rope.anchorX;
    const growing = Math.sign(trail) === -Math.sign(dx);
    const room = growing ? Math.max(0, 1 - Math.abs(trail) / MAX_SWAY) : 1;
    const shift = dx * INERTIA * room * room;
    for (let i = 1; i < rope.points.length; i++) {
        rope.points[i].x -= shift;
        rope.points[i].px -= shift;
    }
}

/** Gives a rope a small sideways swing, as when the page it hangs in first appears. */
export function nudgeRope(rope: Rope, strength: number): void {
    for (let i = 1; i < rope.points.length; i++) {
        rope.points[i].px -= strength * (i / (rope.points.length - 1));
    }
}

const MAX_SWAY = 36;
// The share of its place on screen a string keeps when the page moves under it.
const INERTIA = 0.5;

function push(point: RopePoint, pointer: NonNullable<StepForces['pointer']>, dt: number) {
    const distance = Math.hypot(point.x - pointer.x, point.y - pointer.y);
    if (distance > POINTER_RADIUS) return;
    const falloff = 1 - distance / POINTER_RADIUS;
    point.x += pointer.vx * dt * POINTER_PUSH * falloff;
    point.y += pointer.vy * dt * POINTER_PUSH * falloff * 0.3;
}

/** A smooth SVG path through the rope's points (Catmull-Rom turned into cubic Béziers). */
export function ropePath(points: { x: number; y: number }[]): string {
    if (points.length < 2) return '';
    const r = (n: number) => Math.round(n * 10) / 10;
    let d = `M ${r(points[0].x)} ${r(points[0].y)}`;
    for (let i = 0; i < points.length - 1; i++) {
        const p0 = points[i - 1] ?? points[i];
        const p1 = points[i];
        const p2 = points[i + 1];
        const p3 = points[i + 2] ?? p2;
        d += ` C ${r(p1.x + (p2.x - p0.x) / 6)} ${r(p1.y + (p2.y - p0.y) / 6)}, ${r(p2.x - (p3.x - p1.x) / 6)} ${r(p2.y - (p3.y - p1.y) / 6)}, ${r(p2.x)} ${r(p2.y)}`;
    }
    return d;
}
