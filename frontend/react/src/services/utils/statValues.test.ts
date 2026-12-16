import { describe, expect, it } from 'vitest';
import { formatDurationValue } from './statValues';

describe('formatDurationValue', () => {
    it('reads as hours and minutes, never decimal hours', () => {
        expect(formatDurationValue(90)).toBe('1h 30m');
        expect(formatDurationValue(120)).toBe('2h');
        expect(formatDurationValue(45)).toBe('45m');
        expect(formatDurationValue(0)).toBe('0m');
    });

    it('shows a dash for no value', () => {
        expect(formatDurationValue(null)).toBe('—');
        expect(formatDurationValue(-5)).toBe('—');
    });
});
