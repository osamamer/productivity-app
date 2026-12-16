package org.osama.alarm;

import java.time.DayOfWeek;
import java.time.LocalTime;
import java.util.List;

/** Account alarm defaults plus the evening's wake-up and bedtime alarms. Empty day lists mean every day. */
public record AlarmPreferenceDto(
        AlarmOptions defaults,
        Integer escalateAfterMinutes,
        boolean wakeEnabled,
        LocalTime wakeTime,
        List<DayOfWeek> wakeDays,
        boolean bedtimeEnabled,
        List<DayOfWeek> bedtimeDays,
        String timeZone,
        AlarmOptions wakeOptions,
        AlarmOptions bedtimeOptions
) {
}
