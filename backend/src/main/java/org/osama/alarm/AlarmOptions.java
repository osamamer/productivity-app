package org.osama.alarm;

/**
 * How an alarm rings. Null fields in a stored per-alarm override fall back to the account defaults
 * ({@link #merge}); {@link #DEFAULTS} fills anything still missing.
 */
public record AlarmOptions(
        AlarmSound sound,
        Integer volume,
        Integer riseSeconds,
        Boolean vibrate,
        Integer snoozeMinutes,
        Integer maxSnoozes,
        DismissChallenge challenge
) {
    public static final AlarmOptions DEFAULTS = new AlarmOptions(
            AlarmSound.CHIME, 80, 30, true, 9, 3, DismissChallenge.NONE);
    static final int MAX_RISE_SECONDS = 300;
    static final int MAX_SNOOZE_MINUTES = 60;
    static final int MAX_SNOOZES = 10;

    /** This override's set fields over `base`. */
    public AlarmOptions merge(AlarmOptions base) {
        return new AlarmOptions(
                sound != null ? sound : base.sound,
                volume != null ? volume : base.volume,
                riseSeconds != null ? riseSeconds : base.riseSeconds,
                vibrate != null ? vibrate : base.vibrate,
                snoozeMinutes != null ? snoozeMinutes : base.snoozeMinutes,
                maxSnoozes != null ? maxSnoozes : base.maxSnoozes,
                challenge != null ? challenge : base.challenge);
    }

    /** Throws when a set field is out of range. */
    public AlarmOptions validated() {
        check(volume, 0, 100, "Volume must be between 0 and 100.");
        check(riseSeconds, 0, MAX_RISE_SECONDS, "The volume rise must take at most five minutes.");
        check(snoozeMinutes, 1, MAX_SNOOZE_MINUTES, "Snooze must be between 1 and 60 minutes.");
        check(maxSnoozes, 0, MAX_SNOOZES, "At most ten snoozes are allowed.");
        return this;
    }

    @com.fasterxml.jackson.annotation.JsonIgnore
    public boolean isEmpty() {
        return sound == null && volume == null && riseSeconds == null && vibrate == null
                && snoozeMinutes == null && maxSnoozes == null && challenge == null;
    }

    private static void check(Integer value, int min, int max, String message) {
        if (value != null && (value < min || value > max)) throw new IllegalArgumentException(message);
    }
}
