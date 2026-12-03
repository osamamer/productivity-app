package org.osama.nudge;

public record NudgePreferenceDto(boolean enabled, int dailyLimit, boolean forMe, boolean drift, boolean path,
                                 boolean postponed) {
    static NudgePreferenceDto from(NudgePreference preference) {
        return new NudgePreferenceDto(preference.isEnabled(), preference.getDailyLimit(), preference.isForMe(),
                preference.isDrift(), preference.isPath(), preference.isPostponed());
    }
}
