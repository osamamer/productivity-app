package org.osama.alarm;

import java.time.Instant;

/**
 * One time a device must ring. `key` is stable for that ring, so devices dedupe by it and report it when
 * dismissed. `options` are complete (overrides merged over the account defaults).
 */
public record UpcomingAlarm(
        String key,
        Instant at,
        UpcomingAlarmSource source,
        String title,
        String body,
        String targetUrl,
        String taskId,
        String eventId,
        AlarmOptions options
) {
}
