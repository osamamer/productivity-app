package org.osama.reminder;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.data.jpa.repository.Modifying;

import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Collection;
import org.springframework.data.domain.Pageable;

public interface ReminderRepository extends JpaRepository<Reminder, String> {
    Optional<Reminder> findByEventId(String eventId);
    List<Reminder> findAllByEventIdIn(Collection<String> eventIds);
    void deleteByEventId(String eventId);
    Optional<Reminder> findByTaskIdAndNotificationType(String taskId, NotificationType notificationType);
    List<Reminder> findAllByTaskIdInAndUserId(Collection<String> taskIds, String userId);
    List<Reminder> findAllByTaskIdInAndNotificationType(Collection<String> taskIds, NotificationType notificationType);
    @Modifying
    @Query("update Reminder reminder set reminder.softDeleted = true "
            + "where reminder.taskId in :taskIds and reminder.userId = :userId and reminder.softDeleted = false")
    int softDeleteByTaskIdInAndUserId(@Param("taskIds") Collection<String> taskIds,
                                      @Param("userId") String userId);

    @Modifying
    @Query("update Reminder reminder set reminder.softDeleted = true "
            + "where reminder.taskId = :taskId and reminder.notificationType = :notificationType "
            + "and reminder.userId = :userId and reminder.softDeleted = false")
    int softDeleteByTaskIdAndNotificationType(@Param("taskId") String taskId,
                                              @Param("notificationType") NotificationType notificationType,
                                              @Param("userId") String userId);
    /** Delivered and pending reminders alike, for planning alarms around them. */
    List<Reminder> findAllByUserIdAndNotificationTypeAndDateTimeBetween(
            String userId, NotificationType notificationType, Instant from, Instant to);

    /** Also finds a reminder already replaced by the next date of its series, which is soft-deleted. */
    @Query(value = "select * from reminder where reminder_id = :reminderId and user_id = :userId", nativeQuery = true)
    Optional<Reminder> findIncludingReplaced(@Param("reminderId") String reminderId, @Param("userId") String userId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<Reminder> findByReminderIdAndUserId(String reminderId, String userId);

    @Modifying
    @Query("""
            update Reminder reminder
            set reminder.softDeleted = true
            where reminder.userId = :userId
              and reminder.notificationType = :notificationType
              and reminder.acknowledgedAt is null
              and reminder.softDeleted = false
            """)
    int deletePendingByUserIdAndNotificationType(@Param("userId") String userId,
                                                  @Param("notificationType") NotificationType notificationType);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            select reminder from Reminder reminder
            join fetch reminder.user user
            left join fetch reminder.event event
            left join fetch reminder.task task
            where reminder.acknowledgedAt is null
              and reminder.softDeleted = false
              and reminder.dateTime <= :now
              and reminder.dispatchedAt is null
            order by reminder.dateTime
            """)
    List<Reminder> lockDueForPush(@Param("now") Instant now,
                                  Pageable pageable);

    @Query("""
            select reminder from Reminder reminder
            left join fetch reminder.event event
            left join fetch reminder.task task
            where reminder.userId = :userId
              and reminder.softDeleted = false
              and reminder.acknowledgedAt is null
              and reminder.dateTime <= :now
            order by reminder.dateTime
            """)
    List<Reminder> findDueForUser(@Param("userId") String userId, @Param("now") Instant now);
}
