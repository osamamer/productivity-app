import { format, parseISO } from 'date-fns';
import type { AttentionItem } from './attentionModel';

export type AttentionText = { title: string; text?: string; why: string };

function since(daysLate: number, schedule: string): string {
    if (daysLate === 1) return 'yesterday';
    if (daysLate < 7) return format(parseISO(schedule), 'EEEE');
    return 'a while ago';
}

function minutes(count: number): string {
    if (count <= 1) return 'about now';
    return `in ${count} minutes`;
}

function deadline(daysLeft: number): string {
    if (daysLeft < 0) return 'Its deadline has passed.';
    if (daysLeft === 0) return 'Its deadline is today.';
    if (daysLeft === 1) return 'Its deadline is tomorrow.';
    return `Its deadline is in ${daysLeft} days.`;
}

/** The calm words of a Home attention card: never counting failures, always offering a way out. */
export function attentionText(item: AttentionItem): AttentionText {
    switch (item.kind) {
        case 'overdue':
            return {
                title: `“${item.task.name}” is still open from ${since(item.daysLate, item.task.scheduledPerformDateTime as string)}`,
                why: 'it’s important and was planned for an earlier day.',
            };
        case 'dueSoon':
            return {
                title: `“${item.task.name}” is at ${(item.task.scheduledPerformDateTime as string).slice(11, 16)}`,
                text: `That’s ${minutes(item.minutesLeft)}.`,
                why: 'it starts within the hour.',
            };
        case 'postponed':
            return {
                title: `“${item.name}” keeps moving`,
                text: 'Maybe it doesn’t need a date yet.',
                why: `it has been moved to a later day ${item.times} times.`,
            };
        case 'thread':
            switch (item.reason) {
                case 'deadline':
                    return { title: item.thread.title, text: deadline(item.daysLeft ?? 0), why: 'this thread has a deadline coming up.' };
                case 'review':
                    return { title: item.thread.title, text: 'It’s time to look at this thread again.', why: 'you planned a review for today.' };
                case 'heavy':
                    return { title: item.thread.title, text: 'This one is weighing on you. A small step might lighten it.', why: 'its mental load is high.' };
                case 'stale':
                    return { title: item.thread.title, text: 'Untouched for a while. Still on your mind?', why: 'nothing changed on this thread for two weeks.' };
            }
    }
}
