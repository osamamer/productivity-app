package org.osama.stat;

import org.osama.task.recurrence.TaskRecurrenceFrequency;
import org.osama.task.recurrence.TaskRecurrenceUnit;

import java.time.DayOfWeek;
import java.time.LocalDateTime;
import java.util.List;

/**
 * The tasks a yes/no stat follows: repeating series grouped with their occurrence counts, and one-off tasks
 * from today on. {@code lookalikeSeries} are active repeating tasks with a linked task's name that do not count
 * (their {@code reason} is null).
 */
public record StatLinkedTasksResponse(List<Series> series, List<OneOff> tasks, List<Series> lookalikeSeries) {

    public record Series(
            String seriesId,
            String name,
            StatTaskLinkReason reason,
            boolean statsOwnRepeatingTask,
            boolean active,
            TaskRecurrenceFrequency recurrenceFrequency,
            Integer recurrenceInterval,
            TaskRecurrenceUnit recurrenceUnit,
            List<DayOfWeek> recurrenceDaysOfWeek,
            LocalDateTime nextAt,
            int upcomingCount,
            int completedCount
    ) {}

    public record OneOff(
            String taskId,
            String name,
            StatTaskLinkReason reason,
            LocalDateTime scheduledAt,
            boolean completed
    ) {}
}
