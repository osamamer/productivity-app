package org.osama.evening;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalTime;

/** When a user's evening starts and ends, one row per user. Off until the user turns it on. */
@Getter
@Setter
@Entity
@Table(name = "evening_preference")
public class EveningPreference {
    @Id
    @Column(name = "user_id", nullable = false)
    private String userId;

    @Column(nullable = false)
    private boolean enabled;

    @Column(name = "starts_at", nullable = false)
    private LocalTime startsAt = LocalTime.of(20, 30);

    @Column(nullable = false)
    private LocalTime bedtime = LocalTime.MIDNIGHT;

    @Column(name = "time_zone", nullable = false, length = 64)
    private String timeZone = "UTC";
}
