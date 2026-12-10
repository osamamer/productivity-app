package org.osama.stat;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.osama.requests.NewTaskRequest;
import org.osama.task.Task;
import org.osama.task.TaskRepository;
import org.osama.task.TaskService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Plans a week of stat tasks from the calendar: each stat gets its tasks at the exact days and
 * times chosen, unlike the weekly schedule, which puts every day's task at one shared time.
 * Only the upcoming, unfinished tasks planned for that week are replaced; a task already at a
 * chosen time is kept as it is, and recurring series occurrences are left alone.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class StatWeekPlanService {
    private static final int DEFAULT_IMPORTANCE = 3;
    private static final int MIN_DURATION_MINUTES = 15;
    private static final int MAX_DURATION_MINUTES = 12 * 60;

    /** One planned stat: a local date-time (yyyy-MM-ddTHH:mm) and, optionally, how long it takes. */
    public record PlannedTime(String at, Integer durationMinutes) {
    }

    private final StatService statService;
    private final StatTaskLinkService statTaskLinkService;
    private final TaskService taskService;
    private final TaskRepository taskRepository;

    /** Plans times only; durations already saved on tasks that stay are kept. */
    @Transactional
    public void replaceWeekPlan(LocalDate requestedWeekStart, String requestedTimeZone,
                                Map<String, List<String>> timesByStat, String userId) {
        Map<String, List<PlannedTime>> itemsByStat = new LinkedHashMap<>();
        if (timesByStat != null) {
            timesByStat.forEach((statId, times) -> itemsByStat.put(statId, times == null ? List.of()
                    : times.stream().map(time -> new PlannedTime(time, null)).toList()));
        }
        replaceWeekPlanItems(requestedWeekStart, requestedTimeZone, itemsByStat, userId);
    }

    @Transactional
    public void replaceWeekPlanItems(LocalDate requestedWeekStart, String requestedTimeZone,
                                     Map<String, List<PlannedTime>> itemsByStat, String userId) {
        ZoneId timeZone = statService.resolveTaskTimeZone(requestedTimeZone);
        LocalDateTime now = LocalDateTime.now(timeZone);
        LocalDate weekStart = statService.resolveScheduleWeekStart(requestedWeekStart, now.toLocalDate());
        if (itemsByStat == null || itemsByStat.isEmpty()) return;
        itemsByStat.forEach((statId, items) -> {
            StatDefinition definition = statService.requireBooleanTaskStat(statId, userId);
            Map<LocalDateTime, Integer> wanted = parseItems(items, weekStart);
            replaceStatWeek(definition, weekStart, wanted, timeZone, now, userId);
        });
    }

    private void replaceStatWeek(StatDefinition definition, LocalDate weekStart, Map<LocalDateTime, Integer> wanted,
                                 ZoneId timeZone, LocalDateTime now, String userId) {
        List<Task> upcoming = taskRepository
                .findAllByLinkedStatDefinitionIdAndStatScheduleWeekStartAndUserId(definition.getId(), weekStart, userId)
                .stream()
                .filter(task -> task.getScheduledPerformDateTime() != null
                        && task.getScheduledPerformDateTime().isAfter(now)
                        && !task.isCompleted() && !task.isSkipped())
                .toList();
        Set<LocalDateTime> toCreate = new LinkedHashSet<>(wanted.keySet());
        List<String> toDelete = new ArrayList<>();
        for (Task task : upcoming) {
            LocalDateTime at = task.getScheduledPerformDateTime().truncatedTo(ChronoUnit.MINUTES);
            if (!toCreate.remove(at)) {
                toDelete.add(task.getTaskId());
                continue;
            }
            Integer duration = wanted.get(at);
            if (duration != null && !duration.equals(task.getPlannedDurationMinutes())) {
                task.setPlannedDurationMinutes(duration);
                taskRepository.save(task);
            }
        }
        for (LocalDateTime at : toCreate) {
            if (!at.isAfter(now)) throw new IllegalArgumentException("Plan stats only for times still to come.");
        }
        String taskName = upcoming.isEmpty() ? definition.getName() : upcoming.get(0).getName();
        int importance = upcoming.isEmpty() ? DEFAULT_IMPORTANCE : upcoming.get(0).getImportance();
        toDelete.forEach(taskId -> taskService.deleteTask(taskId, userId, false));
        for (LocalDateTime at : toCreate) {
            NewTaskRequest request = new NewTaskRequest();
            request.setName(taskName);
            request.setDescription("");
            request.setScheduledPerformDateTime(at.toString());
            request.setImportance(importance);
            request.setTimeZone(timeZone.getId());
            Task task = taskService.createTask(request, userId);
            task.setPlannedDurationMinutes(wanted.get(at));
            statTaskLinkService.linkCreatedWeeklyTaskToStat(task, definition, weekStart);
            statService.linkFocusTaskInternal(definition, taskName);
        }
        log.info("Stat week planned: userId={} statDefinitionId={} weekStart={} created={} removed={}",
                userId, definition.getId(), weekStart, toCreate.size(), toDelete.size());
    }

    private Map<LocalDateTime, Integer> parseItems(List<PlannedTime> items, LocalDate weekStart) {
        Map<LocalDateTime, Integer> parsed = new LinkedHashMap<>();
        for (PlannedTime item : items == null ? List.<PlannedTime>of() : items) {
            LocalDateTime at;
            try {
                at = LocalDateTime.parse(item == null ? null : item.at()).truncatedTo(ChronoUnit.MINUTES);
            } catch (DateTimeException | NullPointerException exception) {
                throw new IllegalArgumentException("Choose a valid time for each planned stat.", exception);
            }
            if (at.toLocalDate().isBefore(weekStart) || !at.toLocalDate().isBefore(weekStart.plusWeeks(1))) {
                throw new IllegalArgumentException("Every planned stat must fall in the planned week.");
            }
            Integer duration = item.durationMinutes();
            if (duration != null && (duration < MIN_DURATION_MINUTES || duration > MAX_DURATION_MINUTES)) {
                throw new IllegalArgumentException("A planned stat must last between 15 minutes and 12 hours.");
            }
            parsed.put(at, duration);
        }
        return parsed;
    }
}
