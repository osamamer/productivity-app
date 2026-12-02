import { describe, expect, it } from 'vitest';
import { fitWhenRow, type WhenDetail } from './whenFit';

const widths: Record<WhenDetail, number> = { full: 500, short: 400, compact: 300 };
const fit = (available: number) => fitWhenRow(available, detail => widths[detail]);

describe('fitting the When row', () => {
    it('keeps the normal size and full wording when there is room', () => {
        expect(fit(600)).toEqual({ detail: 'full', scale: 1 });
    });

    it('shrinks the text a little before shortening the wording', () => {
        expect(fit(480)).toEqual({ detail: 'full', scale: 0.96 });
        expect(fit(440)).toEqual({ detail: 'short', scale: 1 });
        expect(fit(340)).toEqual({ detail: 'short', scale: 0.85 });
    });

    it('shrinks the shortest wording as far as it must, so nothing is cut off', () => {
        expect(fit(150)).toEqual({ detail: 'compact', scale: 0.5 });
    });
});
