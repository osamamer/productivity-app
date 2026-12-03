import { describe, expect, it } from 'vitest';
import { activityIcon } from './activityIcon';
import { LEISURE_SUGGESTIONS, leisureSuggestions } from './leisureSuggestions';
import { activityInUse, appSuggestions, screenTimeByActivity, timeByApp } from './leisureScreenTime';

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
        const byActivity = screenTimeByActivity(timeByApp(segments), { steam: 'games' });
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
