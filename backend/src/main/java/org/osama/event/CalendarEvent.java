package org.osama.event;

import jakarta.persistence.*;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.osama.user.User;

import java.time.Instant;
import java.time.LocalDate;

@Data
@NoArgsConstructor
@org.hibernate.annotations.SQLDelete(sql = "UPDATE calendar_event SET soft_deleted = true WHERE event_id = ?")
@org.hibernate.annotations.Where(clause = "soft_deleted = false")
@Entity
@Table(name = "calendar_event")
public class CalendarEvent {
    @Column(name = "soft_deleted", nullable = false)
    private boolean softDeleted;

    @Id
    @Column(name = "event_id", nullable = false)
    private String id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(name = "user_id", insertable = false, updatable = false)
    private String userId;

    @Column(name = "calendar_id", nullable = false)
    private String calendarId;

    // The activity this chunk of time is for (focus, leisure, ...); null for ordinary events.
    @Column(name = "activity_id")
    private String activityId;

    // The task this chunk of time is planned for; null unless it is a focus block.
    @Column(name = "task_id")
    private String taskId;

    @Column(name = "source_id")
    private String sourceId;

    @Column(name = "external_key", length = 512)
    private String externalKey;

    @Column(nullable = false, length = 200)
    private String title;

    @Column(columnDefinition = "TEXT")
    private String description;

    @Column(name = "all_day", nullable = false)
    private boolean allDay;

    @Column(name = "start_date")
    private LocalDate startDate;

    @Column(name = "end_date")
    private LocalDate endDate;

    @Column(name = "start_time")
    private Instant startTime;

    @Column(name = "end_time")
    private Instant endTime;

    @Column(name = "time_zone", nullable = false, length = 80)
    private String timeZone;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private CalendarEventStatus status = CalendarEventStatus.CONFIRMED;

    @Enumerated(EnumType.STRING)
    @Column(name = "recurrence_frequency", nullable = false, length = 20)
    private RecurrenceFrequency recurrenceFrequency = RecurrenceFrequency.NONE;

    /** The series reminder of a local event; single dates may override it. */
    @Column(name = "reminder_minutes_before")
    private Integer reminderMinutesBefore;

    @Column(name = "recurrence_end_date")
    private LocalDate recurrenceEndDate;

    @Column(name = "recurrence_interval")
    private Integer recurrenceInterval;

    @Enumerated(EnumType.STRING)
    @Column(name = "recurrence_unit", length = 20)
    private RecurrenceUnit recurrenceUnit;

    /** Comma-separated, Sunday first; only for a custom recurrence counted in weeks. */
    @Column(name = "recurrence_days_of_week", length = 80)
    private String recurrenceDaysOfWeek;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        createdAt = now;
        updatedAt = now;
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = Instant.now();
    }
}
