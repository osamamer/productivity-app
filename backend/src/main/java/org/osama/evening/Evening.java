package org.osama.evening;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDate;

/**
 * What the person said on one evening. The date is the evening's own date, so an answer given
 * after midnight still belongs to the day before (see {@link EveningSchedule}).
 */
@Getter
@Setter
@Entity
@Table(name = "evening", uniqueConstraints = @UniqueConstraint(columnNames = {"user_id", "evening_date"}))
public class Evening {
    @Id
    @Column(nullable = false)
    private String id;

    @Column(name = "user_id", nullable = false)
    private String userId;

    @Column(name = "evening_date", nullable = false)
    private LocalDate date;

    @Enumerated(EnumType.STRING)
    @Column(length = 16)
    private EveningAnswer answer;

    @Column(name = "parked_note", length = 1000)
    private String parkedNote;

    @Column(length = 40)
    private String unwind;

    @Column(name = "one_thing", length = 200)
    private String oneThing;

    @Enumerated(EnumType.STRING)
    @Column(name = "one_thing_plan", length = 16)
    private OneThingPlan oneThingPlan;

    @Enumerated(EnumType.STRING)
    @Column(length = 16)
    private EveningLanding landing;

    /** Whether the next morning's follow-up has been dealt with. */
    @Column(name = "followed_up", nullable = false)
    private boolean followedUp;
}
