package org.osama.alarm;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalTime;

/** The account's alarm defaults and its evening alarms, one row per user; missing means all defaults. */
@Getter
@Setter
@org.hibernate.annotations.SQLDelete(sql = "UPDATE alarm_preference SET soft_deleted = true WHERE user_id = ?")
@org.hibernate.annotations.Where(clause = "soft_deleted = false")
@Entity
@Table(name = "alarm_preference")
public class AlarmPreference {
    public static final int DEFAULT_ESCALATE_AFTER_MINUTES = 10;

    @Column(name = "soft_deleted", nullable = false)
    private boolean softDeleted;

    @Id
    @Column(name = "user_id", nullable = false)
    private String userId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private AlarmSound sound = AlarmOptions.DEFAULTS.sound();

    @Column(nullable = false)
    private int volume = AlarmOptions.DEFAULTS.volume();

    @Column(name = "rise_seconds", nullable = false)
    private int riseSeconds = AlarmOptions.DEFAULTS.riseSeconds();

    @Column(nullable = false)
    private boolean vibrate = AlarmOptions.DEFAULTS.vibrate();

    @Column(name = "snooze_minutes", nullable = false)
    private int snoozeMinutes = AlarmOptions.DEFAULTS.snoozeMinutes();

    @Column(name = "max_snoozes", nullable = false)
    private int maxSnoozes = AlarmOptions.DEFAULTS.maxSnoozes();

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private DismissChallenge challenge = AlarmOptions.DEFAULTS.challenge();

    @Column(name = "escalate_after_minutes", nullable = false)
    private int escalateAfterMinutes = DEFAULT_ESCALATE_AFTER_MINUTES;

    @Column(name = "wake_enabled", nullable = false)
    private boolean wakeEnabled;

    @Column(name = "wake_time", nullable = false)
    private LocalTime wakeTime = LocalTime.of(7, 0);

    /** Weekdays the wake-up alarm rings on, as {@code RecurrenceDays} stores them; empty means every day. */
    @Column(name = "wake_days", length = 80)
    private String wakeDays;

    @Column(name = "bedtime_enabled", nullable = false)
    private boolean bedtimeEnabled;

    /** Weekdays of the evenings whose bedtime rings; empty means every evening. */
    @Column(name = "bedtime_days", length = 80)
    private String bedtimeDays;

    /** Where the wake-up time is read; the bedtime follows the evening's own time zone. */
    @Column(name = "time_zone", nullable = false, length = 64)
    private String timeZone = "UTC";

    @jakarta.persistence.Convert(converter = AlarmOptionsConverter.class)
    @Column(name = "wake_options", length = 1000)
    private AlarmOptions wakeOptions;

    @jakarta.persistence.Convert(converter = AlarmOptionsConverter.class)
    @Column(name = "bedtime_options", length = 1000)
    private AlarmOptions bedtimeOptions;

    public AlarmOptions options() {
        return new AlarmOptions(sound, volume, riseSeconds, vibrate, snoozeMinutes, maxSnoozes, challenge);
    }
}
