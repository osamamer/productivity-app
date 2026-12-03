package org.osama.task;

import org.jetbrains.annotations.NotNull;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.time.LocalDateTime;
import java.time.LocalDate;

public interface TaskRepository extends JpaRepository<Task, String>,
                                        JpaSpecificationExecutor<Task> {

    interface ProjectTaskCount {
        String getProjectId();

        long getTaskCount();

        long getCompletedTaskCount();
    }

    interface MainTaskOrder {
        String getTaskId();
        int getDisplayOrder();
    }

    Optional<Task> findTaskByTaskId(String taskId);

    Optional<Task> findTaskByTaskIdAndUserId(String taskId, String userId);

    List<Task> findAllByUserIdAndParentIdIsNullOrderByDisplayOrderAsc(String userId);

    @Query("""
            select t.taskId as taskId, t.displayOrder as displayOrder
            from Task t
            where t.userId = :userId and t.parentId is null and t.skipped = false
            order by t.displayOrder, t.completed, t.importance desc, t.creationDateTime desc, t.taskId
            """)
    List<MainTaskOrder> findMainTaskOrder(@Param("userId") String userId);

    List<Task> findAllByUserIdAndParentIdOrderByDisplayOrderAsc(String userId, String parentId);

    List<Task> findAllByUserIdAndParentIdOrderByDisplayOrderAscCreationDateTimeAscTaskIdAsc(
            String userId, String parentId);

    List<Task> findAllByUserId(String userId);

    List<Task> findAllByUserIdAndCompletedFalseAndSkippedFalseAndScheduledPerformDateTimeIsNotNullAndPostponedCountGreaterThanEqualOrderByPostponedCountDesc(
            String userId, int times);

    List<Task> findAllByUserIdAndNameIgnoreCase(String userId, String name);

    List<Task> findAllByUserIdAndScheduledPerformDateTimeGreaterThanEqualOrderByScheduledPerformDateTimeAsc(
            String userId, LocalDateTime scheduledPerformDateTime);

    Optional<Task> findTopByUserIdAndParentIdIsNullOrderByDisplayOrderDesc(String userId);

    Optional<Task> findTopByUserIdAndParentIdOrderByDisplayOrderDesc(String userId, String parentId);

    List<Task> findAllByTaskIdInAndUserId(Collection<String> taskIds, String userId);

    List<Task> findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(String taskSeriesId);

    List<Task> findAllByTaskSeriesIdAndUserIdOrderBySeriesOccurrenceAtAsc(String taskSeriesId, String userId);

    List<Task> findAllByLinkedStatDefinitionIdAndStatScheduleWeekStartAndUserId(
            String linkedStatDefinitionId, LocalDate statScheduleWeekStart, String userId);

    List<Task> findAllByLinkedStatDefinitionIdAndUserId(String linkedStatDefinitionId, String userId);

    @Modifying
    @Query(value = "UPDATE task SET calendar_id = :calendarId WHERE task_series_id = :seriesId AND user_id = :userId",
            nativeQuery = true)
    int updateCalendarForSeries(@Param("seriesId") String seriesId, @Param("userId") String userId,
                                @Param("calendarId") String calendarId);

    List<Task> findAllByTaskSeriesIdAndUserIdAndSeriesOccurrenceAtGreaterThanEqualAndSeriesOccurrenceAtLessThanOrderBySeriesOccurrenceAtAsc(
            String taskSeriesId, String userId, LocalDateTime from, LocalDateTime toExclusive);

    Optional<Task> findByTaskSeriesIdAndSeriesOccurrenceAt(String taskSeriesId, LocalDateTime seriesOccurrenceAt);

    @Query(value = "select exists(select 1 from task where task_series_id = :seriesId "
            + "and series_occurrence_at = :occurrenceAt)", nativeQuery = true)
    boolean existsAnyByTaskSeriesIdAndSeriesOccurrenceAt(@Param("seriesId") String seriesId,
                                                         @Param("occurrenceAt") LocalDateTime occurrenceAt);

    @Query(value = "select exists(select 1 from task where task_series_id = :seriesId and user_id = :userId "
            + "and cast(series_occurrence_at as date) = :occurrenceDate "
            + "and (soft_deleted = true or skip_reason = 'USER'))", nativeQuery = true)
    boolean existsUserRemovedOccurrenceByTaskSeriesIdAndDate(@Param("seriesId") String seriesId,
                                                             @Param("userId") String userId,
                                                             @Param("occurrenceDate") LocalDate occurrenceDate);

    List<Task> findAllByTaskSeriesIdAndSeriesOccurrenceAtAfter(String taskSeriesId, LocalDateTime seriesOccurrenceAt);

    @Query("""
            select t.projectId as projectId,
                   count(t) as taskCount,
                   sum(case when t.completed = true then 1 else 0 end) as completedTaskCount
            from Task t
            where t.userId = :userId
              and t.projectId in :projectIds
              and t.parentId is null
              and t.skipped = false
              and t.softDeleted = false
            group by t.projectId
            """)
    List<ProjectTaskCount> countTasksByProjectIds(@Param("userId") String userId,
                                                  @Param("projectIds") Collection<String> projectIds);

    @Modifying
    @Query("update Task t set t.projectId = null, t.checkpointId = null where t.projectId = :projectId and t.userId = :userId and t.softDeleted = false")
    int clearProjectAssignments(@Param("projectId") String projectId, @Param("userId") String userId);

    @Modifying
    @Query("update Task t set t.checkpointId = null where t.checkpointId = :checkpointId and t.userId = :userId and t.softDeleted = false")
    int clearCheckpointAssignments(@Param("checkpointId") String checkpointId, @Param("userId") String userId);

    interface CheckpointTaskCount {
        String getCheckpointId();
        long getTaskCount();
        long getCompletedTaskCount();
    }

    @Query("""
            select t.checkpointId as checkpointId,
                   count(t) as taskCount,
                   sum(case when t.completed = true then 1 else 0 end) as completedTaskCount
            from Task t
            where t.userId = :userId
              and t.checkpointId in :checkpointIds
              and t.parentId is null
              and t.skipped = false
              and t.softDeleted = false
            group by t.checkpointId
            """)
    List<CheckpointTaskCount> countTasksByCheckpointIds(@Param("userId") String userId,
                                                        @Param("checkpointIds") Collection<String> checkpointIds);

    @Modifying
    @Query("update Task t set t.mentalThreadId = null where t.mentalThreadId = :threadId and t.softDeleted = false")
    int clearMentalThreadAssignments(@Param("threadId") String threadId);
}
