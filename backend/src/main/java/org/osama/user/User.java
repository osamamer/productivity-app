package org.osama.user;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;

@NoArgsConstructor
@AllArgsConstructor
@Builder
@Data
@org.hibernate.annotations.SQLDelete(sql = "UPDATE app_user SET soft_deleted = true WHERE id = ?")
@org.hibernate.annotations.Where(clause = "soft_deleted = false")
@Entity
@Table(name = "app_user")
@JsonIgnoreProperties({"hibernateLazyInitializer", "handler"})
public class User {
    public static final LocalTime DEFAULT_TASK_TIME = LocalTime.of(10, 0);

    @Column(name = "soft_deleted", nullable = false)
    private boolean softDeleted;

    @Id
    @Column(nullable = false)
    private String id;

    @Column
    private String keycloakId;

    @Column(nullable = false)
    private String email;

    @Column(nullable = false)
    private String firstName;

    @Column(nullable = false)
    private String lastName;

    @Column(nullable = false)
    private String username;

    @Column(nullable = false)
    private Boolean active;

    @Builder.Default
    @Column(name = "auto_start_pomodoro_sessions", nullable = false)
    private Boolean autoStartPomodoroSessions = true;

    @Column(name = "pomodoro_sound_id")
    private String pomodoroSoundId;

    @Column(name = "show_completed_home_tasks")
    private Boolean showCompletedHomeTasks;

    @Column(name = "exclude_today_completed_tasks")
    private Boolean excludeTodayCompletedTasks;

    /** The time a task gets when something gives it a day but no time, such as "plan it for tomorrow". */
    @Builder.Default
    @Column(name = "default_task_time", nullable = false)
    private LocalTime defaultTaskTime = DEFAULT_TASK_TIME;

    /** Missed occurrences of daily repeating tasks are removed once their day is over. */
    @Builder.Default
    @Column(name = "auto_delete_leftover_daily_tasks", nullable = false)
    private Boolean autoDeleteLeftoverDailyTasks = false;

    /** Removing a missed occurrence records No on its linked stats; otherwise the day stays empty. */
    @Builder.Default
    @Column(name = "record_no_for_missed_tasks", nullable = false)
    private Boolean recordNoForMissedTasks = false;

    @Builder.Default
    @Column(name = "home_day_end_hour", nullable = false)
    private Integer homeDayEndHour = 0;

    @Column(name = "show_closed_mental_threads")
    private Boolean showClosedMentalThreads;

    @Column(name = "sound_effects_enabled")
    private Boolean soundEffectsEnabled;

    @Column(name = "white_noise_enabled")
    private Boolean whiteNoiseEnabled;

    @Builder.Default
    @Column(name = "mute_focus_noise_during_breaks")
    private Boolean muteFocusNoiseDuringBreaks = true;

    @Column(name = "pomodoro_seconds_mode")
    private Boolean pomodoroSecondsMode;

    @Column(name = "pomodoro_long_break_cooldown")
    private Integer pomodoroLongBreakCooldown;

    @Column(name = "pomodoro_focus_duration")
    private Integer pomodoroFocusDuration;

    @Column(name = "pomodoro_short_break_duration")
    private Integer pomodoroShortBreakDuration;

    @Column(name = "pomodoro_long_break_duration")
    private Integer pomodoroLongBreakDuration;

    @Column(name = "pomodoro_num_focuses")
    private Integer pomodoroNumFocuses;

    @Builder.Default
    @Column(name = "pomodoro_time_adjustment_minutes", nullable = false)
    private Integer pomodoroTimeAdjustmentMinutes = 5;

    @Column(name = "theme_mode")
    private String themeMode;

    @Column(name = "accent_color")
    private String accentColor;

    @Column(name = "meditation_duration_minutes")
    private Integer meditationDurationMinutes;

    @Column(name = "meditation_interval_bells")
    private Integer meditationIntervalBells;

    @Column(name = "meditation_sound")
    private String meditationSound;

    @Builder.Default
    @Column(name = "checkup_notifications_enabled", nullable = false)
    private Boolean checkupNotificationsEnabled = true;

    @Builder.Default
    @Column(name = "repeat_checkup_notifications_enabled", nullable = false)
    private Boolean repeatCheckupNotificationsEnabled = true;

    @Builder.Default
    @Column(name = "checkup_interval_minutes", nullable = false)
    private Integer checkupIntervalMinutes = 180;

    @Builder.Default
    @Column(name = "checkup_start_time", nullable = false)
    private LocalTime checkupStartTime = LocalTime.of(9, 0);

    @Builder.Default
    @Column(name = "checkup_times_per_day", nullable = false)
    private Integer checkupTimesPerDay = 5;

    @Builder.Default
    @Column(name = "checkup_time_zone", nullable = false, length = 64)
    private String checkupTimeZone = ZoneId.systemDefault().getId();

    @Column(nullable = false)
    private LocalDateTime createdAt;

    @Column
    private LocalDateTime modifiedAt;

    @PrePersist
    protected void onCreate() {
        this.createdAt = LocalDateTime.now();
        this.modifiedAt = LocalDateTime.now();
    }

    @PreUpdate
    protected void onUpdate() {
        // Assigned-id fixtures are merged rather than persisted, so repair this
        // invariant here as well as in the normal insert callback.
        if (this.createdAt == null) {
            this.createdAt = LocalDateTime.now();
        }
        this.modifiedAt = LocalDateTime.now();
    }
}
