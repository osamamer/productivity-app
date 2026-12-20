package org.osama.task.recurrence;

import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import lombok.extern.slf4j.Slf4j;
import org.osama.stat.StatTaskLinkService;
import org.osama.task.Task;
import org.osama.task.TaskRepository;
import org.osama.task.TaskService;
import org.osama.user.User;
import org.osama.user.UserRepository;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;

/**
 * Removes the missed days of daily repeating tasks for users who asked for it: an unfinished
 * occurrence goes once its day is over, since the next one has taken its place. A stat linked to it
 * records No for a day nothing was logged on only if the user also asked for that.
 *
 * Limitation: runs every few minutes, so a missed task can linger that long after the day ends.
 */
@Service
@Slf4j
public class LeftoverDailyTaskCleanup {
    private final UserRepository userRepository;
    private final TaskSeriesRepository seriesRepository;
    private final TaskRepository taskRepository;
    private final TaskService taskService;
    private final StatTaskLinkService statTaskLinkService;
    private final TransactionTemplate transaction;
    private final EntityManager entityManager;

    public LeftoverDailyTaskCleanup(UserRepository userRepository,
                                    TaskSeriesRepository seriesRepository,
                                    TaskRepository taskRepository,
                                    TaskService taskService,
                                    StatTaskLinkService statTaskLinkService,
                                    PlatformTransactionManager transactionManager,
                                    EntityManager entityManager) {
        this.entityManager = entityManager;
        this.userRepository = userRepository;
        this.seriesRepository = seriesRepository;
        this.taskRepository = taskRepository;
        this.taskService = taskService;
        this.statTaskLinkService = statTaskLinkService;
        this.transaction = new TransactionTemplate(transactionManager);
    }

    @Scheduled(
            fixedDelayString = "${app.task-series.leftover-cleanup-delay-ms:300000}",
            initialDelayString = "${app.task-series.leftover-cleanup-initial-delay-ms:20000}"
    )
    public void cleanAll() {
        for (User user : userRepository.findAllByActiveTrueAndAutoDeleteLeftoverDailyTasksTrue()) {
            try {
                clean(user.getId());
            } catch (RuntimeException exception) {
                log.error("Leftover daily task cleanup failed: userId={}", user.getId(), exception);
            }
        }
    }

    /** Removes what is left over now, if the user has the setting on. */
    public void clean(String userId) {
        transaction.executeWithoutResult(status -> userRepository.findUserById(userId)
                .filter(user -> Boolean.TRUE.equals(user.getAutoDeleteLeftoverDailyTasks()))
                .ifPresent(this::removeLeftovers));
    }

    private void removeLeftovers(User user) {
        seriesRepository.findAllByUserId(user.getId()).stream()
                .filter(TaskSeries::repeatsDaily)
                .forEach(series -> {
                    LocalDate today = LocalDateTime.now(ZoneId.of(series.getTimeZone()))
                            .minusHours(user.getHomeDayEndHour())
                            .toLocalDate();
                    // Two cleanups of one series take turns, and each sees what the other removed.
                    seriesRepository.lockBySeriesIdAndUserId(series.getSeriesId(), user.getId());
                    leftovers(series, user.getId(), today).stream().filter(this::stillUnfinished).forEach(task -> {
                        if (Boolean.TRUE.equals(user.getRecordNoForMissedTasks())) {
                            statTaskLinkService.recordMissedTask(task, user.getId());
                        }
                        taskService.deleteTaskOccurrence(task.getTaskId(), user.getId(), false);
                    });
                });
    }

    /** Locks the row, so a task ticked just now is kept. */
    private boolean stillUnfinished(Task task) {
        entityManager.refresh(task, LockModeType.PESSIMISTIC_WRITE);
        return !task.isCompleted();
    }

    private List<Task> leftovers(TaskSeries series, String userId, LocalDate today) {
        return taskRepository
                .findAllByTaskSeriesIdAndUserIdOrderBySeriesOccurrenceAtAsc(series.getSeriesId(), userId)
                .stream()
                .filter(task -> !task.isCompleted() && !task.isSkipped())
                .filter(task -> task.getScheduledPerformDateTime() != null)
                .filter(task -> lastDay(task).isBefore(today))
                .toList();
    }

    private static LocalDate lastDay(Task task) {
        return task.getScheduledEndDate() != null
                ? task.getScheduledEndDate()
                : task.getScheduledPerformDateTime().toLocalDate();
    }
}
