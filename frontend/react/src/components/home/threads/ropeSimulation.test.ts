import { describe, expect, it } from 'vitest';
import { createRope, nudgeRope, ropePath, shiftAnchor, stepRope } from './ropeSimulation';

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

    it('lags behind and swings when the page it hangs in moves, then settles', () => {
        const rope = createRope(50, 0, 120, 0);
        shiftAnchor(rope, 30);
        run(rope, 0.1);
        expect(end(rope).x).toBeLessThan(45);
        run(rope, 6);
        expect(end(rope).x).toBeCloseTo(50, 0);
    });

    it('never swings far, however far the page moves', () => {
        const rope = createRope(50, 0, 120, 0);
        let furthest = 0;
        for (let frame = 0; frame < 240; frame++) {
            if (frame < 14) shiftAnchor(rope, 20);
            stepRope(rope, 1 / 60, { time: 0, wind: 0 });
            furthest = Math.max(furthest, Math.abs(end(rope).x - 50));
        }
        expect(furthest).toBeLessThan(40);
        expect(furthest).toBeGreaterThan(10);
    });

    it('swings less for a small move of the page than for a long one', () => {
        const swing = (frames: number) => {
            const rope = createRope(50, 0, 120, 0);
            let furthest = 0;
            for (let frame = 0; frame < 240; frame++) {
                if (frame < frames) shiftAnchor(rope, 10);
                stepRope(rope, 1 / 60, { time: 0, wind: 0 });
                furthest = Math.max(furthest, Math.abs(end(rope).x - 50));
            }
            return furthest;
        };
        expect(swing(2)).toBeLessThan(swing(20) / 2);
    });

    it('bends like a string when the page moves, the top following first', () => {
        const rope = createRope(50, 0, 120, 0);
        shiftAnchor(rope, 20);
        run(rope, 0.05);
        const middle = rope.points[Math.floor(rope.points.length / 2)];
        const straightLine = 50 + (end(rope).x - 50) * (Math.floor(rope.points.length / 2) / (rope.points.length - 1));
        expect(Math.abs(middle.x - straightLine)).toBeGreaterThan(2);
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
