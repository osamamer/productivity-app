package org.osama.alarm;

import java.time.Instant;
import java.util.List;

/** Everything that rings from `generatedAt` to `until`, earliest first. */
public record UpcomingAlarmsResponse(Instant generatedAt, Instant until, List<UpcomingAlarm> alarms) {
}
