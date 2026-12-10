package org.osama.event;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface CalendarEventOccurrenceReminderRepository
        extends JpaRepository<CalendarEventOccurrenceReminder, String> {
    List<CalendarEventOccurrenceReminder> findAllByEventId(String eventId);

    List<CalendarEventOccurrenceReminder> findAllByEventIdIn(Collection<String> eventIds);

    Optional<CalendarEventOccurrenceReminder> findByEventIdAndOccurrenceKey(String eventId, String occurrenceKey);

    void deleteAllByEventId(String eventId);
}
