package org.osama.nudge;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;
import java.time.LocalDate;

/** One nudge that was shown. Each kind appears at most once a day. */
@Getter
@Setter
@Entity
@Table(name = "nudge", uniqueConstraints = @UniqueConstraint(columnNames = {"user_id", "nudge_date", "kind"}))
public class Nudge {
    @Id
    @Column(nullable = false)
    private String id;

    @Column(name = "user_id", nullable = false)
    private String userId;

    @Column(name = "nudge_date", nullable = false)
    private LocalDate date;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private NudgeKind kind;

    /** The task or path it is about. */
    @Column(nullable = false)
    private String subject;

    /** What the person chose; null while unanswered, which counts as ignored once the day is over. */
    @Column(length = 24)
    private String response;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
}
