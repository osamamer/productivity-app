/** How much of the When row is written out: everything, shorter words, or also no "No reminder" text. */
export type WhenDetail = 'full' | 'short' | 'compact';

export type WhenFit = { detail: WhenDetail; scale: number };

// Below these sizes, shorter wording reads better than smaller text.
const SMALLEST_SCALE: Record<WhenDetail, number> = { full: 0.92, short: 0.8, compact: 0 };
const DETAILS: WhenDetail[] = ['full', 'short', 'compact'];

/**
 * The most detail that fits `available` without shrinking the text too far, and the font scale that
 * makes it fit exactly. `naturalWidth` is the row's width at its normal font size; everything in the
 * row is sized in em, so its width follows the font. The last detail shrinks as far as it must:
 * nothing is ever cut off.
 */
export function fitWhenRow(available: number, naturalWidth: (detail: WhenDetail) => number): WhenFit {
    for (const detail of DETAILS) {
        const natural = naturalWidth(detail);
        const scale = natural > available ? available / natural : 1;
        if (scale >= SMALLEST_SCALE[detail]) return { detail, scale };
    }
    return { detail: 'compact', scale: 1 };
}
