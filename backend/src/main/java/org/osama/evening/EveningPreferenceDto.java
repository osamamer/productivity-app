package org.osama.evening;

import java.time.LocalTime;

public record EveningPreferenceDto(boolean enabled, LocalTime startsAt, LocalTime bedtime, String timeZone) {
    static EveningPreferenceDto from(EveningPreference preference) {
        return new EveningPreferenceDto(preference.isEnabled(), preference.getStartsAt(),
                preference.getBedtime(), preference.getTimeZone());
    }
}
