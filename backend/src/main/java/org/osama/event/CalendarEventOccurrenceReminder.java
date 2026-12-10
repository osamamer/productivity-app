package org.osama.event;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** One date of a repeating event whose reminder differs from the series. Null minutes means no reminder. */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "calendar_event_occurrence_reminder")
@org.hibernate.annotations.SQLDelete(sql = "UPDATE calendar_event_occurrence_reminder SET soft_deleted = true WHERE occurrence_reminder_id = ?")
@org.hibernate.annotations.Where(clause = "soft_deleted = false")
public class CalendarEventOccurrenceReminder {
    @Id
    @Column(name = "occurrence_reminder_id", nullable = false)
    private String id;

    @Column(name = "event_id", nullable = false)
    private String eventId;

    @Column(name = "occurrence_key", nullable = false, length = 120)
    private String occurrenceKey;

    @Column(name = "minutes_before")
    private Integer minutesBefore;

    @Column(name = "soft_deleted", nullable = false)
    private boolean softDeleted;
}
