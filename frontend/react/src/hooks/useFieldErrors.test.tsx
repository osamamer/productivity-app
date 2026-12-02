import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useFieldErrors } from './useFieldErrors';

describe('field errors', () => {
    const errors = { name: 'Required', target: undefined };

    it('stay hidden until a field is left', () => {
        const { result } = renderHook(() => useFieldErrors<'name' | 'target'>(errors));
        expect(result.current.errorFor('name')).toBeUndefined();

        act(() => result.current.touch('name'));

        expect(result.current.errorFor('name')).toBe('Required');
        expect(result.current.errorFor('target')).toBeUndefined();
    });

    it('all show once the form is submitted, which reports whether it may go ahead', () => {
        const { result } = renderHook(() => useFieldErrors<'name' | 'target'>(errors));
        let ok = true;

        act(() => { ok = result.current.touchAll(); });

        expect(ok).toBe(false);
        expect(result.current.errorFor('name')).toBe('Required');
    });
});
