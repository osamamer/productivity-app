package org.osama.nudge;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDate;

/** The morning's answer to "what is just for you today?". */
@Getter
@Setter
@Entity
@Table(name = "morning_pick", uniqueConstraints = @UniqueConstraint(columnNames = {"user_id", "pick_date"}))
public class MorningPick {
    @Id
    @Column(nullable = false)
    private String id;

    @Column(name = "user_id", nullable = false)
    private String userId;

    @Column(name = "pick_date", nullable = false)
    private LocalDate date;

    /** Null when the person chose nothing today. */
    @Column(name = "task_id")
    private String taskId;
}
