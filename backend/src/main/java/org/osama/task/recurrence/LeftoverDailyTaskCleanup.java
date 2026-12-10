package org.osama.task.recurrence;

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
 * records No for a day nothing was logged on, as deleting the occurrence by hand would.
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

    public LeftoverDailyTaskCleanup(UserRepository userRepository,
                                    TaskSeriesRepository seriesRepository,
                                    TaskRepository taskRepository,
                                    TaskService taskService,
                                    StatTaskLinkService statTaskLinkService,
                                    PlatformTransactionManager transactionManager) {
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
                    leftovers(series, user.getId(), today).forEach(task -> {
                        statTaskLinkService.recordMissedTask(task, user.getId());
                        taskService.deleteTaskOccurrence(task.getTaskId(), user.getId(), false);
                    });
                });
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
