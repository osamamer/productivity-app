package org.osama.stat;

/** Why a task counts for a yes/no stat, strongest first. */
public enum StatTaskLinkReason {
    /** An occurrence of the stat's own repeating task. */
    REPEATING_TASK,
    /** Planned for the stat: a weekly schedule, Plan the week, or kept after its repeating task was removed. */
    PLANNED,
    /** Named like one of the stat's linked tasks; counts only while the stat has no repeating task. */
    SAME_NAME
}
