package org.osama.alarm;

/** What an alarm setting belongs to. A date's own setting wins over its series'. */
public enum AlarmTargetType {
    TASK,
    TASK_SERIES,
    EVENT,
    EVENT_OCCURRENCE
}
