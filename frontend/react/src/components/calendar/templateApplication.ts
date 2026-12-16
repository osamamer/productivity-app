import { format, parseISO } from 'date-fns';
import type { DayTemplateApplication } from '../../types/DayTemplate';

export interface TemplateRunResult {
    applied: DayTemplateApplication[];
    failedDates: string[];
}

/**
 * Applies a template to each date in turn, in date order. One date failing does not stop the
 * rest; the caller reports which failed. Sequential on purpose: each application also records the
 * template on that day, and parallel requests would race on the same template.
 */
export async function applyTemplateToDates(
    apply: (templateId: string, date: string) => Promise<DayTemplateApplication>,
    templateId: string,
    dates: string[],
): Promise<TemplateRunResult> {
    const result: TemplateRunResult = { applied: [], failedDates: [] };
    for (const date of [...new Set(dates)].sort()) {
        try {
            result.applied.push(await apply(templateId, date));
        } catch (error) {
            console.error(`Failed to apply day template to ${date}:`, error);
            result.failedDates.push(date);
        }
    }
    return result;
}

function listOf(words: string[]): string {
    if (words.length <= 1) return words.join('');
    return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/** "Applied “Workday” to Dec 8", or to "Mon 7, Tue 8 and Wed 9" for several days. */
export function templateAppliedMessage(templateName: string, dates: string[]): string {
    const sorted = [...dates].sort();
    const labels = sorted.map(date => format(parseISO(`${date}T12:00:00`), sorted.length === 1 ? 'MMM d' : 'EEE d'));
    return `Applied “${templateName}” to ${listOf(labels)}`;
}
