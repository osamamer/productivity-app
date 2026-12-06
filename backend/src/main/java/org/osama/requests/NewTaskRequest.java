package org.osama.requests;

import lombok.Data;
import javax.validation.constraints.*;
import org.osama.task.recurrence.TaskRecurrenceFrequency;
import org.osama.task.recurrence.TaskRecurrenceUnit;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.List;

@Data
public class NewTaskRequest {
    @NotNull(message = "Task name is required")
    @Size(min = 1, max = 255, message = "Task name must be between 1 and 255 characters")
    private String name;

    @Size(max = 2000, message = "Description must not exceed 2000 characters")
    private String description;

    private String scheduledPerformDateTime;

    // Last day of a date range (`YYYY-MM-DD`); see TaskDateWindow.
    private String scheduledEndDate;

    private String parentId;

    private String mentalThreadId;

    private String projectId;

    // Puts the task under a checkpoint, and so in that checkpoint's project.
    private String checkpointId;

    private String calendarId;

    @Size(max = 50, message = "Tag must not exceed 50 characters")
    private String tag;

    @Min(value = 0, message = "Importance must be at least 0")
    @Max(value = 10, message = "Importance must not exceed 10")
    private int importance = 0;

    private TaskRecurrenceFrequency recurrenceFrequency;

    private LocalDate recurrenceEndDate;

    private Integer recurrenceInterval;

    private TaskRecurrenceUnit recurrenceUnit;

    private List<DayOfWeek> recurrenceDaysOfWeek;

    private String timeZone;

    private Integer reminderMinutesBefore;
    private boolean reminderMinutesBeforePresent;

    public void setReminderMinutesBefore(Integer reminderMinutesBefore) {
        this.reminderMinutesBefore = reminderMinutesBefore;
        this.reminderMinutesBeforePresent = true;
    }

    public boolean isReminderMinutesBeforePresent() {
        return reminderMinutesBeforePresent;
    }

    public boolean isRecurring() {
        return recurrenceFrequency != null;
    }
}
