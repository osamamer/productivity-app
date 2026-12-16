package org.osama.alarm;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface ReminderAlarmSettingRepository extends JpaRepository<ReminderAlarmSetting, String> {
    Optional<ReminderAlarmSetting> findByUserIdAndTargetTypeAndTargetIdAndOccurrenceKey(
            String userId, AlarmTargetType targetType, String targetId, String occurrenceKey);

    List<ReminderAlarmSetting> findAllByUserIdAndTargetTypeAndTargetIdIn(
            String userId, AlarmTargetType targetType, Collection<String> targetIds);

    List<ReminderAlarmSetting> findAllByUserIdAndTargetTypeIn(String userId, Collection<AlarmTargetType> types);

    @Modifying
    @Query("update ReminderAlarmSetting setting set setting.softDeleted = true where setting.softDeleted = false and setting.userId = :userId "
            + "and setting.targetType = :type and setting.targetId in :targetIds")
    int deleteTargets(@Param("userId") String userId, @Param("type") AlarmTargetType type,
                      @Param("targetIds") Collection<String> targetIds);
}
