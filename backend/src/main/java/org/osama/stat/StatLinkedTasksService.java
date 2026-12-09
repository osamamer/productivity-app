package org.osama.stat;

import org.osama.exceptions.ResourceNotFoundException;
import org.osama.task.Task;
import org.osama.task.recurrence.TaskSeriesRepository;
import org.osama.task.recurrence.TaskSeriesResponse;
import org.osama.task.recurrence.TaskSeriesService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

/** Shows which tasks a yes/no stat follows, so a confusing link can be found and undone. */
@Service
public class StatLinkedTasksService {
    private final StatDefinitionRepository definitionRepository;
    private final StatTaskLinkService statTaskLinkService;
    private final TaskSeriesRepository taskSeriesRepository;
    private final TaskSeriesService taskSeriesService;

    public StatLinkedTasksService(StatDefinitionRepository definitionRepository,
                                  StatTaskLinkService statTaskLinkService,
                                  TaskSeriesRepository taskSeriesRepository,
                                  TaskSeriesService taskSeriesService) {
        this.definitionRepository = definitionRepository;
        this.statTaskLinkService = statTaskLinkService;
        this.taskSeriesRepository = taskSeriesRepository;
        this.taskSeriesService = taskSeriesService;
    }

    @Transactional(readOnly = true)
    public StatLinkedTasksResponse linkedTasks(String definitionId, ZoneId timeZone, String userId) {
        StatDefinition definition = definitionRepository.findByIdAndUserId(definitionId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("No such stat."));
        LocalDateTime now = LocalDateTime.now(timeZone);
        List<StatTaskLinkService.LinkedTask> linked = statTaskLinkService.linkedTasks(definition, userId);

        Map<String, List<StatTaskLinkService.LinkedTask>> bySeries = new LinkedHashMap<>();
        linked.stream()
                .filter(link -> link.task().getTaskSeriesId() != null)
                .forEach(link -> bySeries.computeIfAbsent(link.task().getTaskSeriesId(), id -> new ArrayList<>())
                        .add(link));
        List<StatLinkedTasksResponse.Series> series = bySeries.entrySet().stream()
                .map(entry -> toSeries(entry.getKey(), entry.getValue(), definition, now, userId))
                .flatMap(Optional::stream)
                .sorted(Comparator.comparing(StatLinkedTasksResponse.Series::reason,
                                Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(item -> !item.active()))
                .toList();

        LocalDateTime startOfToday = now.toLocalDate().atStartOfDay();
        List<StatLinkedTasksResponse.OneOff> tasks = linked.stream()
                .filter(link -> link.task().getTaskSeriesId() == null)
                .filter(link -> link.task().getScheduledPerformDateTime() != null
                        && !link.task().getScheduledPerformDateTime().isBefore(startOfToday))
                .filter(link -> !link.task().isSkipped())
                .sorted(Comparator.comparing(link -> link.task().getScheduledPerformDateTime()))
                .map(link -> new StatLinkedTasksResponse.OneOff(link.task().getTaskId(), link.task().getName(),
                        link.reason(), link.task().getScheduledPerformDateTime(), link.task().isCompleted()))
                .toList();
        return new StatLinkedTasksResponse(series, tasks, lookalikeSeries(definition, now, userId));
    }

    private List<StatLinkedTasksResponse.Series> lookalikeSeries(StatDefinition definition, LocalDateTime now,
                                                                 String userId) {
        Map<String, List<StatTaskLinkService.LinkedTask>> bySeries = new LinkedHashMap<>();
        statTaskLinkService.lookalikeTasks(definition, userId).stream()
                .filter(task -> task.getTaskSeriesId() != null)
                .forEach(task -> bySeries.computeIfAbsent(task.getTaskSeriesId(), id -> new ArrayList<>())
                        .add(new StatTaskLinkService.LinkedTask(task, null)));
        return bySeries.entrySet().stream()
                .map(entry -> toSeries(entry.getKey(), entry.getValue(), definition, now, userId))
                .flatMap(Optional::stream)
                .filter(StatLinkedTasksResponse.Series::active)
                .toList();
    }

    private Optional<StatLinkedTasksResponse.Series> toSeries(String seriesId,
                                                              List<StatTaskLinkService.LinkedTask> occurrences,
                                                              StatDefinition definition,
                                                              LocalDateTime now,
                                                              String userId) {
        if (taskSeriesRepository.findBySeriesIdAndUserId(seriesId, userId).isEmpty()) return Optional.empty();
        TaskSeriesResponse rule = taskSeriesService.getSeries(seriesId, userId);
        StatTaskLinkReason reason = occurrences.stream()
                .map(StatTaskLinkService.LinkedTask::reason)
                .filter(Objects::nonNull)
                .min(Comparator.naturalOrder())
                .orElse(null);
        List<LocalDateTime> upcoming = occurrences.stream()
                .map(StatTaskLinkService.LinkedTask::task)
                .filter(task -> !task.isCompleted() && !task.isSkipped())
                .map(StatLinkedTasksService::scheduledAt)
                .filter(Objects::nonNull)
                .filter(at -> at.isAfter(now))
                .sorted()
                .toList();
        int completed = (int) occurrences.stream().filter(link -> link.task().isCompleted()).count();
        return Optional.of(new StatLinkedTasksResponse.Series(
                seriesId,
                rule.name(),
                reason,
                seriesId.equals(definition.getRecurringTaskSeriesId()),
                rule.active(),
                rule.recurrenceFrequency(),
                rule.recurrenceInterval(),
                rule.recurrenceUnit(),
                rule.recurrenceDaysOfWeek(),
                upcoming.isEmpty() ? null : upcoming.get(0),
                upcoming.size(),
                completed));
    }

    private static LocalDateTime scheduledAt(Task task) {
        return task.getScheduledPerformDateTime() != null
                ? task.getScheduledPerformDateTime() : task.getSeriesOccurrenceAt();
    }
}
