package org.osama.alarm;

public enum AlarmHandledAction {
    DISMISSED,
    SKIPPED,
    /** The reminder an escalation follows was opened, so the escalation must not ring. */
    OPENED
}
