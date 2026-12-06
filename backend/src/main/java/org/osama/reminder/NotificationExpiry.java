package org.osama.reminder;

import java.time.Duration;
import java.time.Instant;

/**
 * When a shown notification stops being worth seeing, so clients can take it off the screen.
 * Event and task reminders never expire: they stay until the person deals with them.
 */
public final class NotificationExpiry {
    static final Duration CHECKUP_LIFETIME = Duration.ofHours(2);
    static final Duration EVENING_LIFETIME = Duration.ofHours(2);
    static final Duration SESSION_LIFETIME = Duration.ofMinutes(30);

    private NotificationExpiry() {
    }

    public static Duration lifetime(NotificationType type) {
        return switch (type) {
            case CALENDAR_EVENT, TASK_REMINDER -> null;
            case MENTAL_STATE_CHECKUP -> CHECKUP_LIFETIME;
            case EVENING_CHECK, EVENING_LANDING -> EVENING_LIFETIME;
            case POMODORO_FOCUS_ENDED, POMODORO_BREAK_ENDED, POMODORO_COMPLETED, MEDITATION_COMPLETED -> SESSION_LIFETIME;
        };
    }

    /** The moment a notification scheduled at {@code scheduledAt} expires, or null when it never does. */
    public static Instant expiresAt(NotificationType type, Instant scheduledAt) {
        Duration lifetime = lifetime(type);
        return lifetime == null || scheduledAt == null ? null : scheduledAt.plus(lifetime);
    }
}
