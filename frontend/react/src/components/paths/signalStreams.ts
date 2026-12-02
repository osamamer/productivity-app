import type { PathRoad } from '../../types/Path';
import { PATH_COLORS } from './pathIcons';

/** Geometry of the signal band, in SVG units of its viewBox. */
export const STREAMS_WIDTH = 1000;
export const STREAMS_HEIGHT = 300;
export const SOURCE_Y = 92;
export const MERGE = { x: 500, y: 228 };
const SIDE_MARGIN = 120;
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

/** Where each stream starts, spread evenly across the band; a single stream starts above the merge. */
export function sourceXs(count: number): number[] {
    if (count <= 1) return count === 1 ? [MERGE.x] : [];
    const span = STREAMS_WIDTH - 2 * SIDE_MARGIN;
    return Array.from({ length: count }, (_, index) => SIDE_MARGIN + (index * span) / (count - 1));
}

/** A stream's curve from its source down into the merge point. */
export function streamPath(x: number): string {
    const y0 = SOURCE_Y + 14;
    return `M${x} ${y0} C ${x} ${y0 + 70}, ${MERGE.x + (x - MERGE.x) * 0.18} ${MERGE.y - 70}, ${MERGE.x} ${MERGE.y}`;
}

/** Each input's last four weeks, each week capped at 1: how wide and bright its stream is. */
export function recentInputScores(road: PathRoad): number[] {
    const recent = road.weeks.slice(-RECENT_WEEKS);
    return road.path.signal.inputs.map((_, index) => recent.length === 0 ? 0
        : recent.reduce((sum, week) => sum + Math.min(1, week.inputs[index]?.score ?? 0), 0) / recent.length);
}
