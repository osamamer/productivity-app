import type { MentalThread } from '../../../types/MentalThread';

export const MAX_HANGING_THREADS = 5;

const MIN_WIDTH = 1.2;
const MAX_WIDTH = 5;
const SHORTEST = 78;
const LONGEST = 150;
// Neighbours hang at least this far apart, so their labels never sit side by side.
const MIN_NEIGHBOUR_GAP = 28;

export type HangingThread = {
    thread: MentalThread;
    /** Stroke width in pixels, from the thread's mental load (1–10). */
    width: number;
    /** How far it hangs, in pixels: fixed per thread, not by rank. */
    length: number;
};

/** The open threads taking the most mental space, heaviest first; ties go to the one open longest. */
export function hangingThreads(threads: MentalThread[], max = MAX_HANGING_THREADS): HangingThread[] {
    const chosen = threads
        .filter(thread => thread.status === 'OPEN')
        .sort((a, b) => b.currentMentalLoad - a.currentMentalLoad || a.openedAt.localeCompare(b.openedAt))
        .slice(0, max);
    const lengths = spreadLengths(chosen.map(thread => naturalLength(thread.id)));
    return chosen.map((thread, index) => ({ thread, width: threadWidth(thread.currentMentalLoad), length: lengths[index] }));
}

export function threadWidth(load: number): number {
    const clamped = Math.min(10, Math.max(1, load));
    return Math.round((MIN_WIDTH + (clamped - 1) / 9 * (MAX_WIDTH - MIN_WIDTH)) * 10) / 10;
}

/** A length that stays the same for a thread from day to day. */
export function naturalLength(id: string): number {
    let hash = 0;
    for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    return SHORTEST + hash % (LONGEST - SHORTEST + 1);
}

/** Moves each length away from its left neighbour's until they are far enough apart. */
export function spreadLengths(lengths: number[]): number[] {
    const spread: number[] = [];
    for (const length of lengths) {
        const previous = spread[spread.length - 1];
        if (previous === undefined || Math.abs(length - previous) >= MIN_NEIGHBOUR_GAP) {
            spread.push(length);
            continue;
        }
        const lower = previous - MIN_NEIGHBOUR_GAP;
        const higher = previous + MIN_NEIGHBOUR_GAP;
        spread.push(length >= previous ? (higher <= LONGEST ? higher : lower) : (lower >= SHORTEST ? lower : higher));
    }
    return spread;
}
