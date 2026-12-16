package org.osama.alarm;

public enum UpcomingAlarmSource {
    TASK,
    EVENT,
    /** A notification that was not opened in time. */
    ESCALATION,
    WAKE_UP,
    BEDTIME
}
