package org.osama.nudge;

public enum NudgeKind {
    /** The thing picked in the morning as "just for me" is still waiting in the afternoon. */
    FOR_ME,
    /** A planned task has not started while an app the person named is taking the time. */
    DRIFT,
    /** A path is behind this week, with enough days left to save it. */
    PATH,
    /** A task that keeps being moved to a later day. */
    POSTPONED
}
