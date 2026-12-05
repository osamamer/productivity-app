import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { HomeMode } from './homeMode';
import { useHomeModeEntrance } from './homeModeTransition';

describe('useHomeModeEntrance', () => {
    it('does not slide the first time Home shows', () => {
        const { result } = renderHook(() => useHomeModeEntrance('labor'));
        expect(result.current).toBeNull();
    });

    it('brings leisure in from the right and labor back from the left, like the switch', () => {
        const { result, rerender } = renderHook(({ mode }: { mode: HomeMode }) => useHomeModeEntrance(mode), {
            initialProps: { mode: 'labor' },
        });

        rerender({ mode: 'leisure' });
        expect(result.current).toBe('right');

        rerender({ mode: 'labor' });
        expect(result.current).toBe('left');
    });

    it('keeps the side while the mode stays the same', () => {
        const { result, rerender } = renderHook(({ mode }: { mode: HomeMode }) => useHomeModeEntrance(mode), {
            initialProps: { mode: 'labor' },
        });
        rerender({ mode: 'leisure' });
        rerender({ mode: 'leisure' });
        expect(result.current).toBe('right');
    });
});
