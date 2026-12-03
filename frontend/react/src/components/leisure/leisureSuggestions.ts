import { ActivityColor } from '../../types/Activity';
import { activityIcon } from './activityIcon';

export interface LeisureSuggestion {
    name: string;
    color: ActivityColor;
    // When it fits best; 'any' fits all day.
    fits: 'day' | 'evening' | 'any';
}

export const LEISURE_SUGGESTIONS: LeisureSuggestion[] = [
    { name: 'Read', color: 'blue', fits: 'evening' },
    { name: 'A walk', color: 'green', fits: 'day' },
    { name: 'Music', color: 'violet', fits: 'any' },
    { name: 'Cook something', color: 'orange', fits: 'any' },
    { name: 'Games', color: 'teal', fits: 'evening' },
    { name: 'Draw', color: 'rose', fits: 'any' },
    { name: 'Call a friend', color: 'amber', fits: 'any' },
    { name: 'Stretch', color: 'green', fits: 'evening' },
    { name: 'A bath', color: 'blue', fits: 'evening' },
    { name: 'Journal', color: 'amber', fits: 'evening' },
    { name: 'A puzzle', color: 'slate', fits: 'evening' },
    { name: 'A film', color: 'violet', fits: 'evening' },
    { name: 'Garden', color: 'green', fits: 'day' },
    { name: 'Bike ride', color: 'teal', fits: 'day' },
    { name: 'Nap', color: 'slate', fits: 'day' },
];

const EVENING_FROM_HOUR = 17;
const EVENING_UNTIL_HOUR = 5;

function isEvening(hour: number): boolean {
    return hour >= EVENING_FROM_HOUR || hour < EVENING_UNTIL_HOUR;
}

/**
 * A few things to try that the person does not do yet: anything already covered by one of their
 * activities (the same name or the same recognised kind, so "Reading" hides "Read") is left out.
 * Ideas that fit the time of day come first; the list order breaks ties.
 */
export function leisureSuggestions(activityNames: string[], hour: number, count: number): LeisureSuggestion[] {
    const names = new Set(activityNames.map(name => name.trim().toLowerCase()));
    const kinds = new Set(activityNames.map(name => activityIcon(name).key).filter(Boolean));
    const now = isEvening(hour) ? 'evening' : 'day';
    const rank = (suggestion: LeisureSuggestion) => suggestion.fits === now ? 0 : suggestion.fits === 'any' ? 1 : 2;
    return LEISURE_SUGGESTIONS
        .filter(suggestion => !names.has(suggestion.name.toLowerCase()) && !kinds.has(activityIcon(suggestion.name).key))
        .map((suggestion, index) => ({ suggestion, index }))
        .sort((a, b) => rank(a.suggestion) - rank(b.suggestion) || a.index - b.index)
        .slice(0, count)
        .map(({ suggestion }) => suggestion);
}
