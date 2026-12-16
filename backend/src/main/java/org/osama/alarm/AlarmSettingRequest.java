package org.osama.alarm;

/** `occurrenceKey` names the date of a repeating event an OCCURRENCE-scoped change is for. */
public record AlarmSettingRequest(AlarmKind kind, Integer escalateAfterMinutes, AlarmOptions options,
                                  AlarmSettingScope scope, String occurrenceKey) {
    AlarmSettingDto setting() {
        return new AlarmSettingDto(kind == null ? AlarmKind.NOTIFICATION : kind,
                kind == AlarmKind.ALARM ? null : escalateAfterMinutes,
                options == null ? null : options.validated());
    }
}
