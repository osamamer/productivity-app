package org.osama.task;

import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import com.fasterxml.jackson.databind.annotation.JsonSerialize;
import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.datatype.jsr310.deser.LocalDateDeserializer;
import com.fasterxml.jackson.datatype.jsr310.deser.LocalDateTimeDeserializer;
import com.fasterxml.jackson.datatype.jsr310.ser.LocalDateSerializer;
import com.fasterxml.jackson.datatype.jsr310.ser.LocalDateTimeSerializer;
import jakarta.persistence.*;
import lombok.Data;
import org.osama.user.User;
import org.osama.task.recurrence.TaskRecurrenceFrequency;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
@org.hibernate.annotations.SQLDelete(sql = "UPDATE task SET soft_deleted = true WHERE task_id = ?")
@org.hibernate.annotations.Where(clause = "soft_deleted = false")
@Entity
public class Task {
    @Column(name = "soft_deleted", nullable = false)
    private boolean softDeleted;

    @Id
    @Column(nullable = false)
    private String taskId;

    @Column(nullable = false)
    private String name;

    @Column
    private String description;

    @Column(nullable = false)
    private boolean completed;

    @Column(nullable = false)
    @JsonSerialize(using = LocalDateTimeSerializer.class)
    @JsonDeserialize(using = LocalDateTimeDeserializer.class)
    private LocalDateTime creationDateTime;


    @Column
    @JsonSerialize(using = LocalDateTimeSerializer.class)
    @JsonDeserialize(using = LocalDateTimeDeserializer.class)
    private LocalDateTime scheduledPerformDateTime;

    /** Last day the task may be done on, when it may be done on any day from its scheduled date; see TaskDateWindow. */
    @Column(name = "scheduled_end_date")
    private LocalDate scheduledEndDate;

    @Column(name = "time_zone", length = 80)
    private String timeZone = "UTC";


    @Column
    @JsonSerialize(using = LocalDateTimeSerializer.class)
    @JsonDeserialize(using = LocalDateTimeDeserializer.class)
    private LocalDateTime completionDateTime;


    @Column
    private String parentId;

    @Column
    private String projectId;

    // A task in a project belongs to it through one of its checkpoints; setting this sets projectId.
    @Column(name = "checkpoint_id")
    private String checkpointId;

    @Column
    private String tag;

    @Column
    private int importance;

    @Column(name = "display_order", nullable = false)
    private int displayOrder;

    /** How often a one-off task was moved to a later day; offered for a rethink by {@code nudge/}. */
    @JsonIgnore
    @Column(name = "postponed_count", nullable = false)
    private int postponedCount;

    @Column(name = "mental_thread_id")
    private String mentalThreadId;

    @Column(name = "task_series_id")
    private String taskSeriesId;

    @Column(name = "linked_stat_definition_id")
    @com.fasterxml.jackson.annotation.JsonProperty(access = com.fasterxml.jackson.annotation.JsonProperty.Access.READ_ONLY)
    private String linkedStatDefinitionId;

    // Lets the calendar's week planner tell a stat's planned tasks apart from its other tasks.
    @com.fasterxml.jackson.annotation.JsonProperty(access = com.fasterxml.jackson.annotation.JsonProperty.Access.READ_ONLY)
    @Column(name = "stat_schedule_week_start")
    private LocalDate statScheduleWeekStart;

    // How long a stat task placed by the week planner is meant to take; empty for other tasks.
    @com.fasterxml.jackson.annotation.JsonProperty(access = com.fasterxml.jackson.annotation.JsonProperty.Access.READ_ONLY)
    @Column(name = "planned_duration_minutes")
    private Integer plannedDurationMinutes;

    @Column(name = "calendar_id", nullable = false)
    private String calendarId;

    @Column(name = "series_occurrence_at")
    @JsonSerialize(using = LocalDateTimeSerializer.class)
    @JsonDeserialize(using = LocalDateTimeDeserializer.class)
    private LocalDateTime seriesOccurrenceAt;

    @Column(nullable = false)
    private boolean skipped;

    @Enumerated(EnumType.STRING)
    @Column(name = "skip_reason", length = 30)
    private TaskSkipReason skipReason;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(name = "user_id", insertable = false, updatable = false)
    private String userId;

    @Transient
    private Integer reminderMinutesBefore;

    @Transient
    private TaskRecurrenceFrequency recurrenceFrequency;

    @Transient
    private boolean statLinked;
}
