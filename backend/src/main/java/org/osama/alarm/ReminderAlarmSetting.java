package org.osama.alarm;

import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * How the reminder of a task, a task series, an event or one date of a repeating event arrives. Kept beside the
 * reminder rows rather than on them, because those rows are replaced whenever a reminder moves. Without a row a
 * reminder is a plain notification.
 */
@Getter
@Setter
@NoArgsConstructor
@org.hibernate.annotations.SQLDelete(sql = "UPDATE reminder_alarm_setting SET soft_deleted = true WHERE setting_id = ?")
@org.hibernate.annotations.Where(clause = "soft_deleted = false")
@Entity
@Table(name = "reminder_alarm_setting")
public class ReminderAlarmSetting {
    @Column(name = "soft_deleted", nullable = false)
    private boolean softDeleted;

    @Id
    @Column(name = "setting_id", nullable = false)
    private String id;

    @Column(name = "user_id", nullable = false)
    private String userId;

    @Enumerated(EnumType.STRING)
    @Column(name = "target_type", nullable = false, length = 20)
    private AlarmTargetType targetType;

    @Column(name = "target_id", nullable = false)
    private String targetId;

    /** The date of a repeating event (its reminder occurrence key); empty for every other target. */
    @Column(name = "occurrence_key", nullable = false, length = 120)
    private String occurrenceKey = "";

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private AlarmKind kind = AlarmKind.NOTIFICATION;

    /** For a notification: ring an alarm when it was not opened within this many minutes. */
    @Column(name = "escalate_after_minutes")
    private Integer escalateAfterMinutes;

    @Convert(converter = AlarmOptionsConverter.class)
    @Column(name = "options", length = 1000)
    private AlarmOptions options;

    public AlarmSettingDto toDto() {
        return new AlarmSettingDto(kind, escalateAfterMinutes, options);
    }
}
