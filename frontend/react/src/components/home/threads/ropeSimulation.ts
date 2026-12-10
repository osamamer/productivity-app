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
    /** Puffs of air that have hit it, which picks where the next one lands. */
    puffs: number;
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
    return { anchorX, anchorY, points, length, targetLength: length, phase, heaviness, puffs: 0 };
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
 * The air the page stirs when it moves under the strings (the side drawer opening, for one): what is
 * still moving from earlier steps, fading within about a second, plus this step's move `dx`.
 */
export function stirAir(air: number, dx: number, dt: number): number {
    const next = air * Math.exp(-dt / AIR_FADE) + dx;
    return Math.abs(next) < 0.05 ? 0 : next;
}

/** How far a step's puff pushes a string: mostly the page's move this step, a little more from air still moving. */
export function puffStrength(dx: number, air: number): number {
    return dx * PUFF_PER_PX + air * AIR_PUSH;
}

/**
 * A puff of air pushes a short stretch of the string, somewhere on its lower part, the way the
 * pointer brushes it; one after another they make it ripple instead of leaning like a stick.
 */
export function puffRope(rope: Rope, strength: number): void {
    if (Math.abs(strength) < 0.01) return;
    const n = rope.points.length;
    const top = rope.points[0].y;
    const spot = top + (rope.points[n - 1].y - top) * (PUFF_HIGHEST + (1 - PUFF_HIGHEST) * scatter(++rope.puffs, rope.phase));
    const push = strength / Math.sqrt(rope.heaviness);
    for (let i = 1; i < n; i++) {
        const distance = Math.abs(rope.points[i].y - spot);
        if (distance < PUFF_RADIUS) rope.points[i].x += push * (1 - distance / PUFF_RADIUS);
    }
}

/** A repeatable number in [0, 1) for the `count`th puff on a rope. */
function scatter(count: number, phase: number): number {
    const value = Math.sin(count * 12.9898 + phase * 78.233) * 43758.5453;
    return value - Math.floor(value);
}

/** Gives a rope a small sideways swing, as when the page it hangs in first appears. */
export function nudgeRope(rope: Rope, strength: number): void {
    for (let i = 1; i < rope.points.length; i++) {
        rope.points[i].px -= strength * (i / (rope.points.length - 1));
    }
}

const AIR_FADE = 0.3;
const PUFF_PER_PX = 0.02;
const AIR_PUSH = 0.003;
const PUFF_RADIUS = 22;
// Puffs land on the lower 60% of a string; near the pin they would barely move it.
const PUFF_HIGHEST = 0.4;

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
