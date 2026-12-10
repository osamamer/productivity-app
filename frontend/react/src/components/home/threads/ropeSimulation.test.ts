import { describe, expect, it } from 'vitest';
import { createRope, nudgeRope, puffRope, puffStrength, ropePath, stepRope, stirAir, type Rope } from './ropeSimulation';

const run = (rope: ReturnType<typeof createRope>, seconds: number, wind = 0) => {
    for (let t = 0; t < seconds; t += 1 / 60) stepRope(rope, 1 / 60, { time: t, wind });
};
const end = (rope: ReturnType<typeof createRope>) => rope.points[rope.points.length - 1];

describe('a hanging string', () => {
    it('stays pinned at the top and hangs straight down when nothing moves it', () => {
        const rope = createRope(50, 0, 120, 0);
        run(rope, 2);
        expect(rope.points[0]).toMatchObject({ x: 50, y: 0 });
        expect(end(rope).x).toBeCloseTo(50, 1);
        expect(end(rope).y).toBeCloseTo(120, -1);
    });

    it('swings in a breeze, the free end most', () => {
        const rope = createRope(50, 0, 120, 0);
        run(rope, 1.5, 400);
        expect(Math.abs(end(rope).x - 50)).toBeGreaterThan(Math.abs(rope.points[3].x - 50));
        expect(Math.abs(end(rope).x - 50)).toBeGreaterThan(1);
    });

    it('reels up when its length shrinks and drops again when it grows', () => {
        const rope = createRope(50, 0, 120, 0);
        rope.targetLength = 10;
        run(rope, 1.5);
        expect(end(rope).y).toBeLessThan(15);
        rope.targetLength = 120;
        run(rope, 2);
        expect(end(rope).y).toBeGreaterThan(110);
    });

    it('moves less in the same breeze the heavier it is', () => {
        const light = createRope(50, 0, 120, 0, 1);
        const heavy = createRope(50, 0, 120, 0, 3);
        run(light, 1.5, 400);
        run(heavy, 1.5, 400);
        expect(Math.abs(end(heavy).x - 50)).toBeLessThan(Math.abs(end(light).x - 50));
    });

    // A page sliding 200px to the right over about a quarter of a second, as the side drawer opens.
    const drawerMoves = Array.from({ length: 17 }, (_, frame) => 200 * (Math.min(1, (frame + 1) / 17) - Math.min(1, frame / 17)));

    const blowWithDrawer = (rope: Rope, frames: number) => {
        let air = 0;
        let furthest = 0;
        let firstMoved: number | null = null;
        for (let frame = 0; frame < frames; frame++) {
            const dx = drawerMoves[frame] ?? 0;
            air = stirAir(air, dx, 1 / 60);
            puffRope(rope, puffStrength(dx, air));
            stepRope(rope, 1 / 60, { time: frame / 60, wind: 0 });
            const offset = end(rope).x - rope.anchorX;
            furthest = Math.max(furthest, Math.abs(offset));
            if (firstMoved === null && Math.abs(offset) > 5) firstMoved = frame;
        }
        return { furthest, firstMoved: firstMoved ?? Infinity, air };
    };

    it('is puffed the way the page moves, at once, then settles', () => {
        const rope = createRope(50, 0, 170, 0);
        const { firstMoved, air } = blowWithDrawer(rope, 20);
        expect(end(rope).x).toBeGreaterThan(55);
        expect(firstMoved).toBeLessThan(20);
        const settled = blowWithDrawer(rope, 360);
        expect(air).not.toBe(0);
        expect(settled.air).toBe(0);
        expect(end(rope).x).toBeCloseTo(50, 0);
    });

    it('swings a lot less than the page moves, heavier strings less still', () => {
        const light = blowWithDrawer(createRope(50, 0, 170, 0, 1), 240).furthest;
        const heavy = blowWithDrawer(createRope(50, 0, 190, 0, 3.6), 240).furthest;
        expect(light).toBeLessThan(60);
        expect(light).toBeGreaterThan(25);
        expect(heavy).toBeLessThan(light);
    });

    it('ripples like a string in the puffs instead of leaning like a stick', () => {
        const rope = createRope(50, 0, 170, 0);
        const middle = Math.floor(rope.points.length / 2);
        let air = 0;
        let bend = 0;
        for (let frame = 0; frame < 60; frame++) {
            const dx = drawerMoves[frame] ?? 0;
            air = stirAir(air, dx, 1 / 60);
            puffRope(rope, puffStrength(dx, air));
            stepRope(rope, 1 / 60, { time: frame / 60, wind: 0 });
            const straightLine = 50 + (end(rope).x - 50) * (middle / (rope.points.length - 1));
            bend = Math.max(bend, Math.abs(rope.points[middle].x - straightLine));
        }
        expect(bend).toBeGreaterThan(3);
    });

    it('swings a little when it first appears', () => {
        const rope = createRope(50, 0, 120, 0);
        nudgeRope(rope, 1.6);
        run(rope, 0.2);
        expect(Math.abs(end(rope).x - 50)).toBeGreaterThan(1);
    });

    it('is pushed aside by a pointer moving through it', () => {
        const rope = createRope(50, 0, 120, 0);
        for (let i = 0; i < 6; i++) stepRope(rope, 1 / 60, { time: 0, wind: 0, pointer: { x: 50, y: 100, vx: 900, vy: 0 } });
        expect(end(rope).x).toBeGreaterThan(50.5);
    });
});

describe('ropePath', () => {
    it('draws one smooth curve through every point', () => {
        const d = ropePath([{ x: 0, y: 0 }, { x: 0, y: 10 }, { x: 2, y: 20 }]);
        expect(d.startsWith('M 0 0')).toBe(true);
        expect(d.match(/C /g)).toHaveLength(2);
        expect(d.endsWith('2 20')).toBe(true);
    });
});
