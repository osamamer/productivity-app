package org.osama.task;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeParseException;

/**
 * A task may be done on any day from its scheduled date to its window end. The end is kept only when
 * it is a later day than the start; a one-day window is an ordinary task. Repeating tasks have no window.
 */
public final class TaskDateWindow {
    private TaskDateWindow() {}

    /** The end to store for a requested `YYYY-MM-DD` (null or blank for none), checked against the task. */
    public static LocalDate endFor(Task task, String requestedEnd) {
        if (requestedEnd == null || requestedEnd.isBlank()) return null;
        LocalDate end;
        try {
            end = LocalDate.parse(requestedEnd.trim());
        } catch (DateTimeParseException e) {
            throw new IllegalArgumentException("Invalid end date. Use ISO format: 2024-01-20", e);
        }
        LocalDateTime start = task.getScheduledPerformDateTime();
        if (start == null) throw new IllegalArgumentException("A task needs a date before it can have an end date.");
        if (task.getTaskSeriesId() != null) throw new IllegalArgumentException("A repeating task cannot have a date range.");
        if (end.isBefore(start.toLocalDate())) throw new IllegalArgumentException("The end date cannot be before the task's date.");
        return end.isEqual(start.toLocalDate()) ? null : end;
    }
}
