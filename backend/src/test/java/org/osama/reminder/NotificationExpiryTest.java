package org.osama.reminder;

import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;

class NotificationExpiryTest {
    private static final Instant SCHEDULED = Instant.parse("2026-12-06T09:00:00Z");

    @Test
    void eventAndTaskRemindersNeverExpire() {
        assertThat(NotificationExpiry.expiresAt(NotificationType.CALENDAR_EVENT, SCHEDULED)).isNull();
        assertThat(NotificationExpiry.expiresAt(NotificationType.TASK_REMINDER, SCHEDULED)).isNull();
    }

    @Test
    void checkupsExpireTwoHoursAfterTheyWereDue() {
        assertThat(NotificationExpiry.expiresAt(NotificationType.MENTAL_STATE_CHECKUP, SCHEDULED))
                .isEqualTo(Instant.parse("2026-12-06T11:00:00Z"));
    }

    @Test
    void sessionEndingsExpireAfterHalfAnHour() {
        assertThat(NotificationExpiry.expiresAt(NotificationType.POMODORO_FOCUS_ENDED, SCHEDULED))
                .isEqualTo(Instant.parse("2026-12-06T09:30:00Z"));
    }

    @Test
    void everyKindIsDecided() {
        for (NotificationType type : NotificationType.values()) {
            NotificationExpiry.lifetime(type);
        }
    }
}
