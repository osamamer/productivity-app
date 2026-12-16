package org.osama.alarm;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;

public interface AlarmHandledRepository extends JpaRepository<AlarmHandled, String> {
    List<AlarmHandled> findAllByUserIdAndHandledAtAfter(String userId, Instant after);

    boolean existsByUserIdAndAlarmKey(String userId, String alarmKey);

    List<AlarmHandled> findAllByUserIdAndAlarmKey(String userId, String alarmKey);

    @Modifying
    @Query("update AlarmHandled handled set handled.softDeleted = true where handled.softDeleted = false and handled.handledAt < :before")
    int deleteOlderThan(@Param("before") Instant before);
}
