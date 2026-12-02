import { describe, expect, it } from 'vitest';
import type { PathRoad } from '../../types/Path';
import { blendColors, inputColors, recentInputScores, signalBeam, sourceXs } from './signalStreams';

describe('signal stream colours', () => {
    it('give each input its own colour, starting after the path’s', () => {
        expect(inputColors('#A395F2', 3)).toEqual(['#7FB2F5', '#8DE2D6', '#9BD48A']);
        expect(inputColors('#d7a6e8', 1)).toEqual(['#A395F2']);
    });

    it('blend into a beam led by the strongest input', () => {
        expect(blendColors(['#ff0000', '#0000ff'], [1, 1])).toBe('#800080');
        // A third of the strength gives a ninth of the colour.
        expect(blendColors(['#ff0000', '#0000ff'], [1, 1 / 3])).toBe('#e60019');
    });

    it('stay grey until something has strength', () => {
        expect(blendColors(['#ff0000'], [0])).toBe('#8C8C99');
        expect(blendColors([], [])).toBe('#8C8C99');
    });
});

describe('stream sources', () => {
    it('spread across the band, or sit above the merge when there is one', () => {
        expect(sourceXs(0, 800, 360)).toEqual([]);
        expect(sourceXs(1, 800, 360)).toEqual([360]);
        expect(sourceXs(3, 800, 360)).toEqual([90, 400, 710]);
    });
});

describe('stream strength', () => {
    it('is each input’s last four weeks, each week capped at 1', () => {
        const week = (scores: number[]) => ({ weekStart: '2026-11-01', elapsedDays: 7, strength: 0, inputs: scores.map(score => ({ score, achieved: 0 })) });
        const road = {
            path: { signal: { inputs: [{}, {}] } },
            weeks: [week([0, 0]), week([1.25, 0.5]), week([1, 0.5]), week([0.5, 0]), week([0.5, 1])],
            milestones: [],
        } as unknown as PathRoad;
        expect(recentInputScores(road)).toEqual([0.75, 0.5]);
    });
});

describe('the beam into the road', () => {
    const road = (inputs: object[], strength: number) => ({
        path: { color: '#A395F2', signal: { inputs } },
        weeks: [{ weekStart: '2026-11-01', elapsedDays: 7, strength, inputs: inputs.map(() => ({ score: strength, achieved: 0 })) }],
        milestones: [],
    }) as unknown as PathRoad;

    it('is as bright as the signal, at most fully lit', () => {
        expect(signalBeam(road([{}], 1.2))).toEqual({ color: '#7fb2f5', lit: 1 });
    });

    it('is unlit without inputs', () => {
        expect(signalBeam(road([], 0))).toEqual({ color: '#8C8C99', lit: 0 });
    });
});
