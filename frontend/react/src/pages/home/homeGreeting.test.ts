import { describe, expect, it } from 'vitest';
import { GREETING_VARIANTS, type GreetingContext, greetingSituation, homeGreeting } from './homeGreeting';

// 2026-12-02 is a Wednesday, 2026-12-05 a Saturday.
const at = (time: string, date = '2026-12-02') => new Date(`${date}T${time}:00`);
const labor = (overrides: Partial<GreetingContext> = {}): GreetingContext => ({
    now: at('10:00'), firstName: 'Sam', mode: 'labor', tasksLeft: 4, ...overrides,
});

describe('greetingSituation', () => {
    it('follows the time of day when nothing in particular is going on', () => {
        expect(greetingSituation(labor({ now: at('06:30') }))).toBe('earlyMorning');
        expect(greetingSituation(labor({ now: at('10:00') }))).toBe('morning');
        expect(greetingSituation(labor({ now: at('14:00') }))).toBe('afternoon');
        expect(greetingSituation(labor({ now: at('19:00') }))).toBe('lateDay');
    });

    it('notices the small hours before anything else', () => {
        expect(greetingSituation(labor({ now: at('02:00'), focusRunning: true, allDone: true }))).toBe('lateNight');
    });

    it('speaks to a running focus, then a finished day, then the last task', () => {
        expect(greetingSituation(labor({ focusRunning: true, allDone: true }))).toBe('focus');
        expect(greetingSituation(labor({ allDone: true, tasksLeft: 0 }))).toBe('allDone');
        expect(greetingSituation(labor({ tasksLeft: 1 }))).toBe('oneLeft');
    });

    it('lets the evening be the evening, whatever is left', () => {
        expect(greetingSituation(labor({ now: at('21:00'), eveningStarted: true, overdue: 3 }))).toBe('evening');
        expect(greetingSituation(labor({ now: at('21:00'), mode: 'leisure', eveningStarted: true }))).toBe('evening');
    });

    it('welcomes the first open of the morning', () => {
        expect(greetingSituation(labor({ firstOpenToday: true }))).toBe('welcome');
        expect(greetingSituation(labor({ firstOpenToday: true, now: at('15:00') }))).toBe('afternoon');
    });

    it('knows the weekend during the day', () => {
        expect(greetingSituation(labor({ now: at('11:00', '2026-12-05') }))).toBe('weekend');
        expect(greetingSituation(labor({ now: at('20:00', '2026-12-05') }))).toBe('lateDay');
    });

    it('meets older open tasks gently instead of counting them', () => {
        expect(greetingSituation(labor({ overdue: 2 }))).toBe('gentle');
    });

    it('has its own lines in leisure', () => {
        expect(greetingSituation(labor({ mode: 'leisure', focusRunning: true, allDone: true }))).toBe('leisure');
        expect(greetingSituation(labor({ mode: 'leisure', timerRunning: true }))).toBe('leisureTimer');
    });
});

describe('homeGreeting', () => {
    it('is one of the situation’s lines, with the name in it', () => {
        const greeting = homeGreeting(labor({ allDone: true }));
        const lines = GREETING_VARIANTS.allDone.map(line => line.replace('{,name}', ', Sam'));
        expect(lines).toContain(greeting);
    });

    it('stays the same all day for the same situation, so it does not flicker', () => {
        expect(homeGreeting(labor({ now: at('09:01') }))).toBe(homeGreeting(labor({ now: at('11:59') })));
    });

    it('can pick another line on another day', () => {
        const days = ['01', '02', '03', '04', '07', '08', '09', '10', '11', '14'];
        const greetings = new Set(days.map(day => homeGreeting(labor({ now: at('10:00', `2026-12-${day}`) }))));
        expect(greetings.size).toBeGreaterThan(1);
    });

    it('reads naturally without a name', () => {
        for (const situation of Object.keys(GREETING_VARIANTS) as (keyof typeof GREETING_VARIANTS)[]) {
            for (const line of GREETING_VARIANTS[situation]) {
                const text = line.replace('{,name}', '').replace('{weekday}', 'Saturday');
                expect(text).not.toMatch(/\s[.?,]|\{|\}/);
            }
        }
        expect(homeGreeting(labor({ firstName: '', now: at('11:00', '2026-12-05') }))).toMatch(/Saturday/);
    });

    it('never counts what is left undone', () => {
        const allLines = Object.values(GREETING_VARIANTS).flat().join(' ');
        expect(allLines).not.toMatch(/overdue|behind|late on|\d/i);
    });
});
