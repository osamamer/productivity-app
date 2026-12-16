export interface DurationParts {
    hours: string;
    minutes: string;
}

/** The hours and minutes boxes for a duration in minutes; empty boxes for no value. */
export function durationParts(value: number | null): DurationParts {
    if (value == null || !Number.isFinite(value) || value < 0) return { hours: '', minutes: '' };
    const rounded = Math.round(value);
    return { hours: String(Math.floor(rounded / 60)), minutes: String(rounded % 60) };
}

/**
 * Total minutes from what is typed in the two boxes. An empty box counts as zero and both
 * empty means no value. Minutes past 59 are kept (90 minutes is an hour and a half), so
 * typing a duration in minutes alone works too.
 */
export function durationFromParts({ hours, minutes }: DurationParts): number | null {
    if (hours.trim() === '' && minutes.trim() === '') return null;
    const parsedHours = hours.trim() === '' ? 0 : Number(hours);
    const parsedMinutes = minutes.trim() === '' ? 0 : Number(minutes);
    if (!Number.isSafeInteger(parsedHours) || !Number.isSafeInteger(parsedMinutes)) return null;
    if (parsedHours < 0 || parsedMinutes < 0) return null;
    return parsedHours * 60 + parsedMinutes;
}

/**
 * Moves the minutes box by its arrows: past 59 it rolls into the next hour and below zero it
 * borrows one, so stepping never stops at a wall.
 */
export function stepDurationMinutes(parts: DurationParts, nextMinutes: number): DurationParts {
    const total = (Number(parts.hours) || 0) * 60 + nextMinutes;
    return durationParts(Math.max(0, total));
}
