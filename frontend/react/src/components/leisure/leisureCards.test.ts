import { describe, expect, it } from 'vitest';
import { activityIcon } from './activityIcon';
import { LEISURE_SUGGESTIONS, leisureSuggestions } from './leisureSuggestions';
import { activityInUse, appSuggestions, timeByApp } from './leisureScreenTime';
import { leisureTimeByActivity, timeByActivity } from './leisureTime';
import type { ActivitySession } from '../../types/ActivitySession';
import { coveredMs } from '../day/dayTimelineLayout';

describe('activityIcon', () => {
    it('recognises an activity from any word of its name, in any form', () => {
        expect(activityIcon('Reading').key).toBe('read');
        expect(activityIcon('Play video games').key).toBe('game');
        expect(activityIcon('Evening walk with the dog').key).toBe('walk');
        expect(activityIcon('Guitar practice').key).toBe('play-music');
    });

    it('prefers the more specific word when a name could mean two things', () => {
        expect(activityIcon('Shower').key).toBe('bath');
        expect(activityIcon('Listen to a podcast').key).toBe('podcast');
    });

    it('does not match inside a word', () => {
        expect(activityIcon('Bread').key).not.toBe('read');
    });

    it('falls back to a generic icon for names it does not know', () => {
        expect(activityIcon('Zorbing').key).toBeNull();
    });

    it('has an icon of its own for every suggestion', () => {
        for (const suggestion of LEISURE_SUGGESTIONS) {
            expect(activityIcon(suggestion.name).key, suggestion.name).not.toBeNull();
        }
    });
});

describe('leisureSuggestions', () => {
    it('leaves out what you already do, by name or by kind', () => {
        const names = leisureSuggestions(['music', 'Reading a novel'], 21, 20).map(suggestion => suggestion.name);
        expect(names).not.toContain('Music');
        expect(names).not.toContain('Read');
        expect(names).toContain('Games');
    });

    it('puts ideas for the evening first in the evening and ideas for the day first in the day', () => {
        expect(leisureSuggestions([], 21, 3).every(suggestion => suggestion.fits === 'evening')).toBe(true);
        expect(leisureSuggestions([], 10, 3).every(suggestion => suggestion.fits === 'day')).toBe(true);
    });

    it('counts the small hours as evening', () => {
        expect(leisureSuggestions([], 2, 1)[0].fits).toBe('evening');
    });

    it('returns at most the number asked for', () => {
        expect(leisureSuggestions([], 12, 4)).toHaveLength(4);
    });
});

describe('leisure screen time', () => {
    const steam = { id: 'steam', name: 'Steam', icon: null };
    const code = { id: 'code', name: 'Visual Studio Code', icon: null };
    const spotify = { id: 'spotify', name: 'Spotify', icon: null };
    const apps = { steam, code, spotify };
    const minutes = (count: number) => count * 60_000;
    const segments = [
        { appId: 'steam', start: 0, end: minutes(40), title: null },
        { appId: 'code', start: minutes(40), end: minutes(100), title: null },
        { appId: 'steam', start: minutes(100), end: minutes(120), title: null },
        { appId: 'spotify', start: minutes(120), end: minutes(122), title: null },
    ];

    it('counts an activity’s time from the apps connected to it, with no logging', () => {
        const byActivity = leisureTimeByActivity([], segments, { steam: 'games' }, { start: 0, end: minutes(24 * 60) }, minutes(200));
        expect(byActivity.get('games')).toBe(minutes(60));
        expect(byActivity.size).toBe(1);
    });

    it('knows an activity is going on while its app is the one in use', () => {
        expect(activityInUse(segments, { spotify: 'music' }, minutes(123))).toBe('music');
        expect(activityInUse(segments, { spotify: 'music' }, minutes(130))).toBeNull();
        expect(activityInUse(segments, { steam: 'games' }, minutes(123))).toBeNull();
    });

    it('offers leisure apps that belong to no activity, most used first, leaving out work and brief visits', () => {
        const suggested = appSuggestions(timeByApp(segments), apps, {}, 5);
        expect(suggested.map(suggestion => suggestion.app.id)).toEqual(['steam']);
        expect(appSuggestions(timeByApp(segments), apps, { steam: 'games' }, 5)).toEqual([]);
    });
});

describe('time today', () => {
    const hours = (count: number) => count * 3_600_000;
    const at = (hour: number) => new Date(Date.UTC(2026, 11, 3) + hours(hour)).toISOString();
    const today = { start: Date.UTC(2026, 11, 3), end: Date.UTC(2026, 11, 4) };
    const timer = (overrides: Partial<ActivitySession>): ActivitySession => ({
        id: 't1', activityId: 'games', eventId: null, title: 'Games', startedAt: at(20), endedAt: null,
        pausedAt: null, pausedMillis: 0, targetEndAt: null, elapsedSeconds: 0, active: true, paused: false,
        ...overrides,
    });

    it('counts only today’s part of a timer left running since yesterday, not the whole day and night', () => {
        const sinceLastNight = timer({ startedAt: new Date(today.start - hours(1)).toISOString() });
        const now = today.start + hours(22);

        expect(timeByActivity([sinceLastNight], today, now)).toEqual([{ activityId: 'games', ms: hours(22) }]);
    });

    it('counts a running countdown only up to its end, where it ends itself', () => {
        const countdown = timer({ targetEndAt: at(20.5) });
        expect(timeByActivity([countdown], today, today.start + hours(23))[0].ms).toBe(hours(0.5));
    });

    it('counts a running timer only up to now', () => {
        const now = today.start + hours(21);
        expect(timeByActivity([timer({})], today, now)[0].ms).toBe(hours(1));
    });

    it('leaves out the part of a timer that ran on into tomorrow', () => {
        const overnight = timer({ startedAt: at(23), endedAt: at(26), active: false });
        expect(timeByActivity([overnight], today, today.end + hours(5))[0].ms).toBe(hours(1));
    });

    it('counts a timer once even when it is listed twice', () => {
        const ended = timer({ endedAt: at(21), active: false });
        expect(timeByActivity([ended, ended], today, today.end)[0].ms).toBe(hours(1));
    });

    it('counts time once when a timer runs while a connected app is in use', () => {
        const ended = timer({ endedAt: at(21), active: false });
        const playing = [{ appId: 'steam', start: today.start + hours(20.5), end: today.start + hours(21.5) }];

        const byActivity = leisureTimeByActivity([ended], playing, { steam: 'games' }, today, today.end);

        expect(byActivity.get('games')).toBe(hours(1.5));
    });

    it('counts app time only inside today and up to now', () => {
        const segments = [
            { appId: 'steam', start: today.start - hours(2), end: today.start + hours(1) },
            { appId: 'steam', start: today.start + hours(9), end: today.start + hours(12) },
        ];
        const byActivity = leisureTimeByActivity([], segments, { steam: 'games' }, today, today.start + hours(10));

        expect(byActivity.get('games')).toBe(hours(2));
    });
});

describe('coveredMs', () => {
    it('counts overlapping time once', () => {
        expect(coveredMs([{ start: 0, end: 10 }, { start: 5, end: 15 }, { start: 20, end: 25 }, { start: 21, end: 22 }])).toBe(20);
    });

    it('ignores empty and backwards intervals', () => {
        expect(coveredMs([{ start: 5, end: 5 }, { start: 9, end: 3 }])).toBe(0);
    });
});
