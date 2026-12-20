package org.osama.alarm;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The alarm schedule as it travels in a silent push, which Android stores and rings from without the app running.
 * A push holds about 4 KB, so only the earliest alarms that fit are sent: `until` is the time the list is complete
 * up to, and a device keeps what it already had after it.
 */
record AlarmPushPayload(Instant until, List<UpcomingAlarm> alarms) {
    static final String TYPE = "ALARM_SCHEDULE";
    private static final int MAX_BYTES = 2800;
    private static final int MAX_TITLE_LENGTH = 80;
    // Keys, separators and the two numbers of one entry.
    private static final int ENTRY_OVERHEAD = 60;
    private static final int OPTIONS_BYTES = 160;

    static AlarmPushPayload of(UpcomingAlarmsResponse upcoming) {
        List<UpcomingAlarm> fitting = new ArrayList<>();
        List<AlarmOptions> options = new ArrayList<>();
        int bytes = 0;
        for (UpcomingAlarm alarm : upcoming.alarms()) {
            bytes += ENTRY_OVERHEAD + size(alarm.key()) + size(title(alarm)) + size(alarm.body());
            if (!options.contains(alarm.options())) {
                options.add(alarm.options());
                bytes += OPTIONS_BYTES;
            }
            if (bytes > MAX_BYTES) return new AlarmPushPayload(alarm.at().minusMillis(1), List.copyOf(fitting));
            fitting.add(alarm);
        }
        return new AlarmPushPayload(upcoming.until(), List.copyOf(fitting));
    }

    /** True when a device holding `this` rings exactly as one holding `next` would: only past alarms were dropped. */
    boolean stillCovers(AlarmPushPayload next, Instant now) {
        return alarms.stream().filter(alarm -> alarm.at().isAfter(now)).toList().equals(next.alarms());
    }

    Map<String, Object> data(String owner, Instant sentAt) {
        List<AlarmOptions> options = alarms.stream().map(UpcomingAlarm::options).distinct().toList();
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("type", TYPE);
        data.put("owner", owner);
        data.put("sentAt", sentAt.toEpochMilli());
        data.put("until", until.toEpochMilli());
        data.put("options", options);
        data.put("alarms", alarms.stream().map(alarm -> Map.of(
                "key", alarm.key(), "due", alarm.at().toEpochMilli(), "title", title(alarm),
                "body", alarm.body(), "options", options.indexOf(alarm.options()))).toList());
        return data;
    }

    private static String title(UpcomingAlarm alarm) {
        String title = alarm.title() == null ? "" : alarm.title();
        return title.length() <= MAX_TITLE_LENGTH ? title : title.substring(0, MAX_TITLE_LENGTH - 1) + "…";
    }

    private static int size(String text) {
        return text.getBytes(StandardCharsets.UTF_8).length;
    }
}
