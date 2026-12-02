import type { PathRoad } from '../../types/Path';
import { PATH_COLORS } from './pathIcons';
import { recentStrength } from './pathsSummary';

/** Heights in the streams above the road, in pixels: sources at the top, all meeting at the merge, whose beam runs into the road's far end. */
export const STREAMS_HEIGHT = 216;
export const SOURCE_Y = 62;
export const MERGE_Y = 172;
const SIDE_MARGIN = 90;
const RECENT_WEEKS = 4;

/** A colour per signal input, starting after the path's own colour so the first input stands apart from the road. */
export function inputColors(pathColor: string, count: number): string[] {
    const start = Math.max(0, PATH_COLORS.indexOf(pathColor.toUpperCase()));
    return Array.from({ length: count }, (_, index) => PATH_COLORS[(start + 1 + index) % PATH_COLORS.length]);
}

function rgb(hex: string): number[] {
    return [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16));
}

/**
 * The merged beam's colour: the inputs' colours mixed by weight squared, so the strongest input
 * leads and weak ones only tint it. Grey when nothing has any strength yet.
 */
export function blendColors(colors: string[], weights: number[]): string {
    const squared = weights.map(weight => Math.max(0, weight) ** 2);
    const total = squared.reduce((sum, weight) => sum + weight, 0);
    if (colors.length === 0 || total === 0) return '#8C8C99';
    const mixed = [0, 1, 2].map(channel =>
        colors.reduce((sum, color, index) => sum + rgb(color)[channel] * squared[index], 0) / total);
    return `#${mixed.map(value => Math.round(value).toString(16).padStart(2, '0')).join('')}`;
}

/** Where each stream starts, spread evenly across the width; a single stream starts above the merge. */
export function sourceXs(count: number, width: number, mergeX: number): number[] {
    if (count <= 1) return count === 1 ? [mergeX] : [];
    const span = width - 2 * SIDE_MARGIN;
    return Array.from({ length: count }, (_, index) => SIDE_MARGIN + (index * span) / (count - 1));
}

/** A stream's curve from its source down into the merge point. */
export function streamPath(x: number, mergeX: number): string {
    const y0 = SOURCE_Y + 14;
    return `M${x} ${y0} C ${x} ${y0 + 52}, ${mergeX + (x - mergeX) * 0.18} ${MERGE_Y - 52}, ${mergeX} ${MERGE_Y}`;
}

/** Each input's last four weeks, each week capped at 1: how wide and bright its stream is. */
export function recentInputScores(road: PathRoad): number[] {
    const recent = road.weeks.slice(-RECENT_WEEKS);
    return road.path.signal.inputs.map((_, index) => recent.length === 0 ? 0
        : recent.reduce((sum, week) => sum + Math.min(1, week.inputs[index]?.score ?? 0), 0) / recent.length);
}

export interface SignalBeam {
    color: string;
    /** 0 to 1: how brightly the merged signal lights the road. */
    lit: number;
}

/** What the streams merge into, lighting the road from its far end. */
export function signalBeam(road: PathRoad): SignalBeam {
    const { inputs } = road.path.signal;
    return {
        color: blendColors(inputColors(road.path.color, inputs.length), recentInputScores(road)),
        lit: inputs.length ? Math.min(1, recentStrength(road.weeks)) : 0,
    };
}
