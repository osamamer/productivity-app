import { useLayoutEffect, type RefObject } from 'react';
import { fitWhenRow } from './whenFit';

/**
 * Sets the row's font size and `data-detail` so that its content always fits its width. Both are
 * written to the element rather than rendered, because finding the size means measuring the row at
 * its normal size first; React must not set either of them.
 */
export function useWhenRowFit(rowRef: RefObject<HTMLElement>, content: string): void {
    useLayoutEffect(() => {
        const row = rowRef.current;
        if (!row) return undefined;
        const fit = () => {
            const available = row.clientWidth;
            if (available === 0) return;
            row.style.fontSize = '';
            const { detail, scale } = fitWhenRow(available, candidate => {
                row.dataset.detail = candidate;
                // Nothing in the row shrinks, so what does not fit shows up as scrollable width.
                return row.scrollWidth > available ? row.scrollWidth + 1 : available;
            });
            row.dataset.detail = detail;
            if (scale < 1) row.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(row).fontSize) * scale * 100) / 100}px`;
        };
        fit();
        const observer = new ResizeObserver(fit);
        observer.observe(row);
        // The web font can arrive after the first measurement.
        let cancelled = false;
        void document.fonts?.ready.then(() => { if (!cancelled) fit(); });
        return () => {
            cancelled = true;
            observer.disconnect();
        };
    }, [rowRef, content]);
}
