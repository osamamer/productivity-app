package org.osama.alarm;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/** An alarm that must not ring (again): dismissed on a device, skipped ahead of time, or an opened reminder. */
@Getter
@Setter
@NoArgsConstructor
@org.hibernate.annotations.SQLDelete(sql = "UPDATE alarm_handled SET soft_deleted = true WHERE handled_id = ?")
@org.hibernate.annotations.Where(clause = "soft_deleted = false")
@Entity
@Table(name = "alarm_handled")
public class AlarmHandled {
    @Column(name = "soft_deleted", nullable = false)
    private boolean softDeleted;

    @Id
    @Column(name = "handled_id", nullable = false)
    private String id;

    @Column(name = "user_id", nullable = false)
    private String userId;

    @Column(name = "alarm_key", nullable = false, length = 200)
    private String alarmKey;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private AlarmHandledAction action;

    @Column(name = "handled_at", nullable = false)
    private Instant handledAt;
}
