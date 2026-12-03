import { describe, expect, it } from 'vitest';
import { countdownClock, countdownIcon, fractionLeft, secondsLeft } from './countdownFormatting';
import type { TimedApp } from '../../services/desktop';

describe('boundary countdowns on Home', () => {
    it('rounds the time left up to whole seconds and never below zero', () => {
        expect(secondsLeft(10_001, 0)).toBe(11);
        expect(secondsLeft(0, 5_000)).toBe(0);
    });

    it('reads as minutes and seconds, with hours only when needed', () => {
        expect(countdownClock(65)).toBe('1:05');
        expect(countdownClock(9)).toBe('0:09');
        expect(countdownClock(3725)).toBe('1:02:05');
    });

    it('fills by the share of time left, clamped for counters longer than their total', () => {
        expect(fractionLeft(30, 120)).toBe(0.25);
        expect(fractionLeft(500, 300)).toBe(1);
        expect(fractionLeft(5, 0)).toBe(1);
    });

    it('takes the icon of the timed app with the same name', () => {
        const apps = [{ id: 'music.desktop', name: 'Music', icon: 'data:music', aliases: [], settings: null }] as TimedApp[];
        const counter = { key: 'a', name: 'Music', deadline: 0, totalSeconds: 60, action: 'close' as const };
        expect(countdownIcon(counter, apps)).toBe('data:music');
        expect(countdownIcon({ ...counter, name: 'Firefox' }, apps)).toBeNull();
    });
});
