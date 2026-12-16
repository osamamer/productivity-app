import { describe, expect, it } from 'vitest';
import { durationFromParts, durationParts, stepDurationMinutes } from './durationInputUtils';

describe('durationParts', () => {
    it('splits minutes into the hours and minutes boxes', () => {
        expect(durationParts(95)).toEqual({ hours: '1', minutes: '35' });
        expect(durationParts(0)).toEqual({ hours: '0', minutes: '0' });
    });

    it('leaves both boxes empty without a value', () => {
        expect(durationParts(null)).toEqual({ hours: '', minutes: '' });
    });
});

describe('durationFromParts', () => {
    it('adds hours and minutes, an empty box counting as zero', () => {
        expect(durationFromParts({ hours: '1', minutes: '30' })).toBe(90);
        expect(durationFromParts({ hours: '2', minutes: '' })).toBe(120);
        expect(durationFromParts({ hours: '', minutes: '45' })).toBe(45);
    });

    it('accepts minutes past an hour, so a duration can be typed in minutes alone', () => {
        expect(durationFromParts({ hours: '', minutes: '90' })).toBe(90);
    });

    it('is no value when both boxes are empty', () => {
        expect(durationFromParts({ hours: '', minutes: '' })).toBeNull();
    });
});

describe('stepDurationMinutes', () => {
    it('rolls past 59 minutes into the next hour', () => {
        expect(stepDurationMinutes({ hours: '1', minutes: '55' }, 60)).toEqual({ hours: '2', minutes: '0' });
    });

    it('borrows an hour below zero and stops at nothing', () => {
        expect(stepDurationMinutes({ hours: '1', minutes: '0' }, -5)).toEqual({ hours: '0', minutes: '55' });
        expect(stepDurationMinutes({ hours: '0', minutes: '0' }, -5)).toEqual({ hours: '0', minutes: '0' });
    });
});
