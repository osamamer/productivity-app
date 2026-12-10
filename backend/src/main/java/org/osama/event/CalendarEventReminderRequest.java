package org.osama.event;

/** `occurrenceKey` names the date a repeating local event's `EVENT`-scoped change is for. */
public record CalendarEventReminderRequest(Integer minutesBefore, CalendarEventReminderScope scope,
                                           String occurrenceKey) {
}
