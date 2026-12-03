import { CalendarEvent } from '../../types/CalendarEvent';
import { expandCalendarEvent } from '../calendar/recurrence';
import { eveningInstant } from './eveningClock';

/** Whether something on the calendar ends after bedtime that night. Planned time (chunks and focus) does not count. */
export function hasLateEvent(events: CalendarEvent[], date: string, bedtime: string): boolean {
    const bed = eveningInstant(date, bedtime);
    const nightEnd = eveningInstant(date, '04:59');
    return events
        .filter(event => !event.allDay && !event.activityId && !event.taskId)
        .some(event => expandCalendarEvent(event, bed, nightEnd).some(occurrence => (
            occurrence.status !== 'CANCELLED'
            && new Date(occurrence.start) < nightEnd
            && new Date(occurrence.end) > bed
        )));
}
