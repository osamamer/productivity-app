package org.osama.alarm;

import lombok.extern.slf4j.Slf4j;
import org.osama.recurrence.RecurrenceDays;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.DateTimeException;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.List;

@Service
@Slf4j
public class AlarmPreferenceService {
    private final AlarmPreferenceRepository repository;

    public AlarmPreferenceService(AlarmPreferenceRepository repository) {
        this.repository = repository;
    }

    /** The stored row, or an unsaved one holding the defaults. */
    AlarmPreference entity(String userId) {
        return repository.findById(userId).orElseGet(() -> {
            AlarmPreference preference = new AlarmPreference();
            preference.setUserId(userId);
            return preference;
        });
    }

    @Transactional(readOnly = true)
    public AlarmPreferenceDto get(String userId) {
        return toDto(entity(userId));
    }

    @Transactional
    public AlarmPreferenceDto save(AlarmPreferenceDto request, String userId) {
        if (request == null) throw new IllegalArgumentException("Alarm settings are required.");
        AlarmPreference preference = entity(userId);
        if (request.defaults() != null) {
            AlarmOptions options = request.defaults().validated().merge(preference.options());
            preference.setSound(options.sound());
            preference.setVolume(options.volume());
            preference.setRiseSeconds(options.riseSeconds());
            preference.setVibrate(options.vibrate());
            preference.setSnoozeMinutes(options.snoozeMinutes());
            preference.setMaxSnoozes(options.maxSnoozes());
            preference.setChallenge(options.challenge());
        }
        if (request.escalateAfterMinutes() != null) {
            int minutes = request.escalateAfterMinutes();
            if (minutes < 1 || minutes > AlarmSettingService.MAX_ESCALATE_AFTER_MINUTES) {
                throw new IllegalArgumentException("Escalation must come between 1 minute and 4 hours after the reminder.");
            }
            preference.setEscalateAfterMinutes(minutes);
        }
        preference.setWakeEnabled(request.wakeEnabled());
        if (request.wakeTime() != null) preference.setWakeTime(request.wakeTime().withSecond(0).withNano(0));
        preference.setWakeDays(RecurrenceDays.encode(request.wakeDays()));
        preference.setBedtimeEnabled(request.bedtimeEnabled());
        preference.setBedtimeDays(RecurrenceDays.encode(request.bedtimeDays()));
        if (request.timeZone() != null && !request.timeZone().isBlank()) {
            preference.setTimeZone(zoneOrUtc(request.timeZone()).getId());
        }
        preference.setWakeOptions(request.wakeOptions() == null ? null : request.wakeOptions().validated());
        preference.setBedtimeOptions(request.bedtimeOptions() == null ? null : request.bedtimeOptions().validated());
        repository.save(preference);
        log.info("Alarm settings saved: userId={} wakeEnabled={} bedtimeEnabled={}",
                userId, preference.isWakeEnabled(), preference.isBedtimeEnabled());
        return toDto(preference);
    }

    static AlarmPreferenceDto toDto(AlarmPreference preference) {
        LocalTime wake = preference.getWakeTime();
        return new AlarmPreferenceDto(preference.options(), preference.getEscalateAfterMinutes(),
                preference.isWakeEnabled(), wake, List.copyOf(RecurrenceDays.decode(preference.getWakeDays())),
                preference.isBedtimeEnabled(), List.copyOf(RecurrenceDays.decode(preference.getBedtimeDays())),
                preference.getTimeZone(), preference.getWakeOptions(), preference.getBedtimeOptions());
    }

    static ZoneId zoneOrUtc(String id) {
        try {
            return ZoneId.of(id == null || id.isBlank() ? "UTC" : id);
        } catch (DateTimeException e) {
            log.warn("Unknown time zone for alarms, using UTC: zone={} error={}", id, e.getMessage(), e);
            return ZoneId.of("UTC");
        }
    }
}
