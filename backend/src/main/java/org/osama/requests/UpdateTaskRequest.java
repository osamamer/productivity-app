package org.osama.requests;

import com.fasterxml.jackson.annotation.JsonSetter;
import lombok.Data;

@Data
public class UpdateTaskRequest {
    private String name;
    private String description;
    private Boolean completed;
    private String tag;
    private Integer importance;

    private String scheduledPerformDateTime;
    // Absent keeps the window only when the date does not change; a new date without it makes a one-day task.
    private String scheduledEndDate;
    private boolean scheduledEndDatePresent;
    private String timeZone;
    private Integer reminderMinutesBefore;
    private boolean reminderMinutesBeforePresent;

    private String projectId;
    private boolean projectIdPresent;
    private String checkpointId;
    private boolean checkpointIdPresent;
    private String calendarId;
    private boolean calendarIdPresent;
    private String calendarScope;

    public void setReminderMinutesBefore(Integer reminderMinutesBefore) {
        this.reminderMinutesBefore = reminderMinutesBefore;
        this.reminderMinutesBeforePresent = true;
    }

    public boolean isReminderMinutesBeforePresent() {
        return reminderMinutesBeforePresent;
    }

    @JsonSetter("scheduledEndDate")
    public void setScheduledEndDate(String scheduledEndDate) {
        this.scheduledEndDate = scheduledEndDate;
        this.scheduledEndDatePresent = true;
    }

    @JsonSetter("projectId")
    public void setProjectId(String projectId) {
        this.projectId = projectId;
        this.projectIdPresent = true;
    }

    @JsonSetter("checkpointId")
    public void setCheckpointId(String checkpointId) {
        this.checkpointId = checkpointId;
        this.checkpointIdPresent = true;
    }

    @JsonSetter("calendarId")
    public void setCalendarId(String calendarId) {
        this.calendarId = calendarId;
        this.calendarIdPresent = true;
    }
}
