package org.osama.alarm;

/** `options` null means the account defaults. */
public record AlarmSettingDto(AlarmKind kind, Integer escalateAfterMinutes, AlarmOptions options) {
    public static final AlarmSettingDto PLAIN = new AlarmSettingDto(AlarmKind.NOTIFICATION, null, null);

    @com.fasterxml.jackson.annotation.JsonIgnore
    public boolean isPlain() {
        return kind != AlarmKind.ALARM && escalateAfterMinutes == null && (options == null || options.isEmpty());
    }
}
