package org.osama.nudge;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

/** Which nudges a user wants, one row per user. Off until the user turns them on. */
@Getter
@Setter
@Entity
@Table(name = "nudge_preference")
public class NudgePreference {
    @Id
    @Column(name = "user_id", nullable = false)
    private String userId;

    @Column(nullable = false)
    private boolean enabled;

    @Column(name = "daily_limit", nullable = false)
    private int dailyLimit = 3;

    @Column(name = "for_me", nullable = false)
    private boolean forMe = true;

    @Column(nullable = false)
    private boolean drift = true;

    @Column(nullable = false)
    private boolean path = true;

    @Column(nullable = false)
    private boolean postponed = true;

    /** Nudges ignored before this do not count against a kind that was turned on again. */
    @Column(name = "changed_at", nullable = false)
    private Instant changedAt = Instant.EPOCH;

    public boolean allows(NudgeKind kind) {
        return enabled && switch (kind) {
            case FOR_ME -> forMe;
            case DRIFT -> drift;
            case PATH -> path;
            case POSTPONED -> postponed;
        };
    }

    public void turnOff(NudgeKind kind) {
        switch (kind) {
            case FOR_ME -> forMe = false;
            case DRIFT -> drift = false;
            case PATH -> path = false;
            case POSTPONED -> postponed = false;
        }
    }
}
