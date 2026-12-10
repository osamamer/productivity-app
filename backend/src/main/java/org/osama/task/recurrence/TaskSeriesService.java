package org.osama.task.recurrence;

import lombok.extern.slf4j.Slf4j;
import org.osama.calendar.CalendarService;
import org.osama.exceptions.ResourceNotFoundException;
import org.osama.requests.NewTaskRequest;
import org.osama.requests.UpdateTaskRequest;
import org.osama.stat.StatTaskLinkService;
import org.osama.task.Task;
import org.osama.task.TaskRepository;
import org.osama.task.TaskSkipReason;
import org.osama.task.TaskService;
import org.osama.task.recurrence.events.TaskSeriesOccurrencesChangedEvent;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.DateTimeException;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

@Service
@Slf4j
public class TaskSeriesService {
    private static final int OCCURRENCE_LOOKBACK_DAYS = 365;
    private static final int OCCURRENCE_HORIZON_DAYS = 90;

    private final TaskSeriesRepository seriesRepository;
    private final TaskRepository taskRepository;
    private final TaskService taskService;
    private final StatTaskLinkService statTaskLinkService;
    private final ApplicationEventPublisher eventPublisher;
    private final CalendarService calendarService;

    public TaskSeriesService(TaskSeriesRepository seriesRepository,
                             TaskRepository taskRepository,
                             TaskService taskService,
                             StatTaskLinkService statTaskLinkService,
                             ApplicationEventPublisher eventPublisher,
                             CalendarService calendarService) {
        this.seriesRepository = seriesRepository;
        this.taskRepository = taskRepository;
        this.taskService = taskService;
        this.statTaskLinkService = statTaskLinkService;
        this.eventPublisher = eventPublisher;
        this.calendarService = calendarService;
    }

    @Transactional
    public Task createSeries(NewTaskRequest request, String userId) {
        validateRule(request.getRecurrenceFrequency(), request.getRecurrenceEndDate(),
                request.getRecurrenceInterval(), request.getRecurrenceUnit(), request.getTimeZone(),
                request.getRecurrenceDaysOfWeek(), request.getScheduledPerformDateTime());

        if (request.getParentId() != null && !request.getParentId().isBlank()) {
            throw new IllegalArgumentException("Recurring subtasks are not supported yet.");
        }

        Task firstOccurrence = taskService.createTask(request, userId);
        TaskSeries series = createSeriesForTask(firstOccurrence, request.getRecurrenceFrequency(),
                request.getRecurrenceEndDate(), request.getRecurrenceInterval(), request.getRecurrenceUnit(),
                request.getRecurrenceDaysOfWeek(), request.getTimeZone());
        attachOccurrence(firstOccurrence, series, firstOccurrence.getScheduledPerformDateTime());
        materializeOccurrences(series, userId);
        log.info("Task series created: userId={} seriesId={} firstTaskId={} frequency={}",
                userId, series.getSeriesId(), firstOccurrence.getTaskId(), series.getRecurrenceFrequency());
        return firstOccurrence;
    }

    @Transactional
    public TaskSeriesResponse createSeriesFromTask(String taskId, TaskSeriesRuleRequest request, String userId) {
        Task task = taskService.getTaskForUserOrThrow(taskId, userId);
        if (task.getParentId() != null) {
            throw new IllegalArgumentException("Recurring subtasks are not supported yet.");
        }
        if (task.getTaskSeriesId() != null) {
            return getSeries(task.getTaskSeriesId(), userId);
        }
        if (task.getScheduledPerformDateTime() == null) {
            throw new IllegalArgumentException("A recurring task needs a scheduled date and time.");
        }

        validateRule(request.getRecurrenceFrequency(), request.getRecurrenceEndDate(),
                request.getRecurrenceInterval(), request.getRecurrenceUnit(), request.getTimeZone(),
                request.getRecurrenceDaysOfWeek(), task.getScheduledPerformDateTime().toString());
        TaskSeries series = createSeriesForTask(task, request.getRecurrenceFrequency(), request.getRecurrenceEndDate(),
                request.getRecurrenceInterval(), request.getRecurrenceUnit(), request.getRecurrenceDaysOfWeek(),
                request.getTimeZone());
        series.setRepeatSubtasks(Boolean.TRUE.equals(request.getRepeatSubtasks()));
        seriesRepository.save(series);
        attachOccurrence(task, series, task.getScheduledPerformDateTime());
        materializeOccurrences(series, userId);
        log.info("Task converted to recurring series: userId={} taskId={} seriesId={}",
                userId, taskId, series.getSeriesId());
        return toResponse(series, userId);
    }

    @Transactional(readOnly = true)
    public TaskSeriesResponse getSeries(String seriesId, String userId) {
        return toResponse(seriesRepository.findBySeriesIdAndUserId(seriesId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Task series not found: " + seriesId)), userId);
    }

    @Transactional
    public TaskSeriesResponse renameSeries(String seriesId, String name, String userId) {
        TaskSeries series = seriesRepository.lockBySeriesIdAndUserId(seriesId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Task series not found: " + seriesId));
        String normalizedName = normalizeSeriesName(name);
        if (normalizedName.equals(series.getName())) {
            return toResponse(series, userId);
        }

        series.setName(normalizedName);
        TaskSeries saved = seriesRepository.save(series);
        List<Task> occurrences = taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(seriesId);
        occurrences.forEach(occurrence -> occurrence.setName(normalizedName));
        taskRepository.saveAll(occurrences);
        log.info("Task series renamed: userId={} seriesId={} name={} occurrenceCount={}",
                userId, seriesId, normalizedName, occurrences.size());
        return toResponse(saved, userId);
    }

    @Transactional(readOnly = true)
    public Optional<TaskSeriesResponse> getSeriesForTask(String taskId, String userId) {
        return taskService.getTaskForUser(taskId, userId)
                .filter(task -> task.getTaskSeriesId() != null)
                .map(task -> getSeries(task.getTaskSeriesId(), userId));
    }

    @Transactional
    public TaskSeriesResponse updateSeries(String seriesId, TaskSeriesUpdateRequest request, String userId) {
        TaskSeries series = seriesRepository.lockBySeriesIdAndUserId(seriesId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Task series not found: " + seriesId));

        TaskRecurrenceFrequency frequency = request.getRecurrenceFrequency() == null
                ? series.getRecurrenceFrequency() : request.getRecurrenceFrequency();
        String timeZone = request.getTimeZone() == null ? series.getTimeZone() : request.getTimeZone();
        List<DayOfWeek> recurrenceDaysOfWeek = request.getRecurrenceDaysOfWeek() == null
                ? frequency == TaskRecurrenceFrequency.CUSTOM
                    ? TaskRecurrenceDays.decode(series.getRecurrenceDaysOfWeek())
                    : List.of()
                : request.getRecurrenceDaysOfWeek();
        LocalDateTime startDateTime = request.getStartDateTime() == null
                ? series.getStartDateTime() : request.getStartDateTime();
        boolean timeOnlyChange = isTimeOnlyChange(series, request, frequency, timeZone,
                recurrenceDaysOfWeek, startDateTime);
        validateRule(frequency, request.getRecurrenceEndDate(), request.getRecurrenceInterval(),
                request.getRecurrenceUnit(), timeZone, recurrenceDaysOfWeek, startDateTime.toString());
        validateImportance(request.getImportance());

        if (!timeOnlyChange) {
            skipFutureOccurrences(series.getSeriesId(), TaskSkipReason.SERIES_CHANGED);
        }
        series.setRecurrenceFrequency(frequency);
        if (request.getImportance() != null) {
            series.setImportance(request.getImportance());
        }
        if (request.getCalendarId() != null && !request.getCalendarId().isBlank()) {
            String calendarId = calendarService.resolveCalendarId(request.getCalendarId(), userId);
            series.setCalendarId(calendarId);
            taskRepository.updateCalendarForSeries(seriesId, userId, calendarId);
            taskRepository.findAllByTaskSeriesIdAndUserIdOrderBySeriesOccurrenceAtAsc(seriesId, userId)
                    .forEach(occurrence -> occurrence.setCalendarId(calendarId));
        }
        series.setRecurrenceEndDate(request.getRecurrenceEndDate());
        series.setRecurrenceInterval(frequency == TaskRecurrenceFrequency.CUSTOM
                ? request.getRecurrenceInterval() : null);
        series.setRecurrenceUnit(frequency == TaskRecurrenceFrequency.CUSTOM
                ? request.getRecurrenceUnit() : null);
        series.setRecurrenceDaysOfWeek(frequency == TaskRecurrenceFrequency.CUSTOM
                ? TaskRecurrenceDays.encode(recurrenceDaysOfWeek) : null);
        series.setStartDateTime(startDateTime);
        series.setTimeZone(timeZone);
        if (request.getActive() != null) {
            series.setActive(request.getActive());
        }
        if (request.getRepeatSubtasks() != null) {
            series.setRepeatSubtasks(request.getRepeatSubtasks());
        }
        TaskSeries saved = seriesRepository.save(series);
        if (request.getImportance() != null) {
            updateOccurrenceImportance(saved.getSeriesId(), userId, request.getImportance());
        }
        if (saved.isActive()) {
            if (timeOnlyChange) {
                rescheduleExistingOccurrences(saved, userId);
            }
            materializeOccurrences(saved, userId);
            eventPublisher.publishEvent(new TaskSeriesOccurrencesChangedEvent(saved.getSeriesId(), userId));
        }
        log.info("Task series updated: userId={} seriesId={} active={} frequency={} startDateTime={} importance={}",
                userId, seriesId, saved.isActive(), saved.getRecurrenceFrequency(),
                saved.getStartDateTime(), saved.getImportance());
        return toResponse(saved, userId);
    }

    @Transactional
    public TaskSeriesResponse updateImportance(String seriesId, Integer importance, String userId) {
        TaskSeries series = seriesRepository.lockBySeriesIdAndUserId(seriesId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Task series not found: " + seriesId));
        if (importance == null) {
            throw new IllegalArgumentException("Task priority is required.");
        }
        validateImportance(importance);

        series.setImportance(importance);
        TaskSeries saved = seriesRepository.save(series);
        updateOccurrenceImportance(seriesId, userId, importance);
        log.info("Task series priority updated: userId={} seriesId={} importance={}",
                userId, seriesId, importance);
        return toResponse(saved, userId);
    }

    /**
     * Sets the reminder of the series and of every unfinished occurrence from today on, today's included
     * even when its time has passed, as it may be the one being edited. Earlier and completed occurrences
     * keep theirs.
     */
    @Transactional
    public TaskSeriesResponse updateReminder(String seriesId, Integer reminderMinutesBefore, String userId) {
        TaskSeries series = seriesRepository.lockBySeriesIdAndUserId(seriesId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Task series not found: " + seriesId));
        series.setReminderMinutesBefore(reminderMinutesBefore);
        TaskSeries saved = seriesRepository.save(series);
        LocalDateTime today = LocalDate.now(ZoneId.of(series.getTimeZone())).atStartOfDay();
        List<Task> upcoming = taskRepository.findAllByTaskSeriesIdAndUserIdOrderBySeriesOccurrenceAtAsc(seriesId, userId)
                .stream()
                .filter(task -> !task.isCompleted() && task.getScheduledPerformDateTime() != null
                        && !task.getScheduledPerformDateTime().isBefore(today))
                .toList();
        upcoming.forEach(task -> {
            UpdateTaskRequest update = new UpdateTaskRequest();
            update.setReminderMinutesBefore(reminderMinutesBefore);
            taskService.updateTask(task.getTaskId(), update, userId);
        });
        log.info("Task series reminder updated: userId={} seriesId={} minutesBefore={} occurrenceCount={}",
                userId, seriesId, reminderMinutesBefore, upcoming.size());
        return toResponse(saved, userId);
    }

    private void updateOccurrenceImportance(String seriesId, String userId, int importance) {
        List<Task> occurrences = taskRepository.findAllByTaskSeriesIdAndUserIdOrderBySeriesOccurrenceAtAsc(
                seriesId, userId);
        occurrences.forEach(task -> task.setImportance(importance));
        taskRepository.saveAll(occurrences);
    }

    @Transactional
    public void stopSeries(String seriesId, String userId) {
        TaskSeries series = seriesRepository.lockBySeriesIdAndUserId(seriesId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Task series not found: " + seriesId));
        LocalDateTime now = LocalDateTime.now();
        LocalDateTime futureOccurrenceBoundary = series.getStartDateTime().isAfter(now)
                ? series.getStartDateTime()
                : now;
        // Keep the series anchor as the ordinary task that remains after repeat is disabled.
        skipOccurrencesAfter(series.getSeriesId(), futureOccurrenceBoundary, TaskSkipReason.SERIES_STOPPED);
        series.setActive(false);
        seriesRepository.save(series);
        log.info("Task series stopped and future occurrences hidden: userId={} seriesId={}", userId, seriesId);
    }

    @Transactional
    public void deactivateSeries(String seriesId, String userId) {
        TaskSeries series = seriesRepository.lockBySeriesIdAndUserId(seriesId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Task series not found: " + seriesId));
        if (!series.isActive()) return;
        series.setActive(false);
        seriesRepository.save(series);
        log.info("Task series deactivated: userId={} seriesId={}", userId, seriesId);
    }

    @Scheduled(
            fixedDelayString = "${app.task-series.expansion-delay-ms:21600000}",
            initialDelayString = "${app.task-series.expansion-initial-delay-ms:10000}"
    )
    @Transactional
    public void expandActiveSeries() {
        for (TaskSeries series : seriesRepository.findAllByActiveTrue()) {
            try {
                materializeOccurrences(series, series.getUserId());
            } catch (RuntimeException exception) {
                log.error("Task series expansion failed: seriesId={} userId={}",
                        series.getSeriesId(), series.getUserId(), exception);
            }
        }
    }

    private TaskSeries createSeriesForTask(Task task,
                                           TaskRecurrenceFrequency frequency,
                                           LocalDate endDate,
                                           Integer interval,
                                           TaskRecurrenceUnit unit,
                                           List<DayOfWeek> daysOfWeek,
                                           String timeZone) {
        TaskSeries series = new TaskSeries();
        series.setSeriesId(UUID.randomUUID().toString());
        series.setUser(task.getUser());
        series.setName(task.getName());
        series.setDescription(task.getDescription());
        series.setTag(task.getTag());
        series.setImportance(task.getImportance());
        series.setMentalThreadId(task.getMentalThreadId());
        series.setProjectId(task.getProjectId());
        series.setCalendarId(task.getCalendarId());
        series.setStartDateTime(task.getScheduledPerformDateTime());
        series.setRecurrenceFrequency(frequency);
        series.setRecurrenceEndDate(endDate);
        series.setRecurrenceInterval(frequency == TaskRecurrenceFrequency.CUSTOM ? interval : null);
        series.setRecurrenceUnit(frequency == TaskRecurrenceFrequency.CUSTOM ? unit : null);
        series.setRecurrenceDaysOfWeek(frequency == TaskRecurrenceFrequency.CUSTOM
                ? TaskRecurrenceDays.encode(daysOfWeek) : null);
        series.setTimeZone(normalizeTimeZone(timeZone));
        series.setReminderMinutesBefore(task.getReminderMinutesBefore());
        series.setActive(true);
        return seriesRepository.save(series);
    }

    private void materializeOccurrences(TaskSeries series, String userId) {
        LocalDateTime now = LocalDateTime.now();
        LocalDateTime from = now.minusDays(OCCURRENCE_LOOKBACK_DAYS);
        if (series.getStartDateTime().isAfter(from)) {
            from = series.getStartDateTime();
        }
        LocalDateTime through = now.plusDays(OCCURRENCE_HORIZON_DAYS);
        List<LocalDateTime> occurrenceDates = TaskRecurrenceCalculator.occurrencesBetween(series, from, through);
        List<Task> newOccurrences = new ArrayList<>();
        LocalDate today = LocalDate.now(ZoneId.of(series.getTimeZone()));
        List<Task> existingOccurrences = taskRepository
                .findAllByTaskSeriesIdAndUserIdOrderBySeriesOccurrenceAtAsc(series.getSeriesId(), userId);

        for (LocalDateTime occurrenceDate : occurrenceDates) {
            Optional<Task> existingOccurrence = taskRepository.findByTaskSeriesIdAndSeriesOccurrenceAt(
                    series.getSeriesId(), occurrenceDate);
            if (existingOccurrence.isPresent()) {
                Task existingTask = existingOccurrence.get();
                if (!occurrenceDate.toLocalDate().isBefore(today)
                        && existingTask.isSkipped() && existingTask.getSkipReason() != TaskSkipReason.USER) {
                    existingTask.setSkipped(false);
                    existingTask.setSkipReason(null);
                    taskRepository.save(existingTask);
                }
                continue;
            }
            // Time changes keep history at its original time. Reserve those dates,
            // including completed future occurrences, when expanding the new rule.
            if (existingOccurrences.stream().anyMatch(task -> task.getSeriesOccurrenceAt() != null
                    && task.getSeriesOccurrenceAt().toLocalDate().equals(occurrenceDate.toLocalDate())
                    && (task.isCompleted() || occurrenceDate.toLocalDate().isBefore(today)))) {
                continue;
            }
            // A user-deleted occurrence remains in the table as a tombstone.
            // The active-row lookup hides it, but its unique series/date slot
            // must stay reserved so expansion cannot recreate the occurrence.
            if (taskRepository.existsUserRemovedOccurrenceByTaskSeriesIdAndDate(
                    series.getSeriesId(), userId, occurrenceDate.toLocalDate())) {
                continue;
            }
            if (taskRepository.existsAnyByTaskSeriesIdAndSeriesOccurrenceAt(series.getSeriesId(), occurrenceDate)) {
                continue;
            }
            NewTaskRequest occurrenceRequest = new NewTaskRequest();
            occurrenceRequest.setName(series.getName());
            occurrenceRequest.setDescription(series.getDescription());
            occurrenceRequest.setScheduledPerformDateTime(occurrenceDate.toString());
            occurrenceRequest.setTag(series.getTag());
            occurrenceRequest.setImportance(series.getImportance());
            occurrenceRequest.setMentalThreadId(series.getMentalThreadId());
            occurrenceRequest.setProjectId(series.getProjectId());
            occurrenceRequest.setCalendarId(series.getCalendarId());
            occurrenceRequest.setTimeZone(series.getTimeZone());
            occurrenceRequest.setReminderMinutesBefore(series.getReminderMinutesBefore());

            Task occurrence = taskService.createTaskFromSeries(occurrenceRequest, userId);
            attachOccurrence(occurrence, series, occurrenceDate);
            copySeriesSubtasks(series, occurrence, userId);
            newOccurrences.add(occurrence);
        }
        // Preserve newest-first ordering with one rewrite instead of rewriting
        // every existing task once for every generated occurrence.
        taskService.prependSeriesOccurrences(newOccurrences, userId);
        if (series.isRepeatSubtasks()) {
            taskRepository.findAllByTaskSeriesIdAndUserIdOrderBySeriesOccurrenceAtAsc(series.getSeriesId(), userId)
                    .forEach(occurrence -> copySeriesSubtasks(series, occurrence, userId));
        }
    }

    private boolean isTimeOnlyChange(TaskSeries series, TaskSeriesUpdateRequest request,
                                    TaskRecurrenceFrequency frequency, String timeZone,
                                    List<DayOfWeek> recurrenceDaysOfWeek, LocalDateTime startDateTime) {
        if (startDateTime.equals(series.getStartDateTime())
                || !startDateTime.toLocalDate().equals(series.getStartDateTime().toLocalDate())
                || frequency != series.getRecurrenceFrequency()
                || !Objects.equals(timeZone, series.getTimeZone())
                || !Objects.equals(request.getRecurrenceEndDate(), series.getRecurrenceEndDate())) {
            return false;
        }
        if (frequency != TaskRecurrenceFrequency.CUSTOM) return true;
        return Objects.equals(request.getRecurrenceInterval(), series.getRecurrenceInterval())
                && request.getRecurrenceUnit() == series.getRecurrenceUnit()
                && recurrenceDaysOfWeek.equals(TaskRecurrenceDays.decode(series.getRecurrenceDaysOfWeek()));
    }

    private void rescheduleExistingOccurrences(TaskSeries series, String userId) {
        ZoneId zone = ZoneId.of(series.getTimeZone());
        LocalDate today = LocalDate.now(zone);
        LocalDateTime from = today.atStartOfDay();
        if (series.getStartDateTime().isAfter(from)) from = series.getStartDateTime();
        LocalDateTime through = today.plusDays(OCCURRENCE_HORIZON_DAYS).atTime(LocalTime.MAX);
        List<LocalDateTime> targetOccurrences = TaskRecurrenceCalculator.occurrencesBetween(series, from, through);
        Map<LocalDate, List<Task>> existingByDate = new HashMap<>();
        taskRepository.findAllByTaskSeriesIdAndUserIdOrderBySeriesOccurrenceAtAsc(series.getSeriesId(), userId)
                .forEach(task -> {
                    if (task.getSeriesOccurrenceAt() != null) {
                        existingByDate.computeIfAbsent(task.getSeriesOccurrenceAt().toLocalDate(), ignored -> new ArrayList<>())
                                .add(task);
                    }
                });

        for (LocalDateTime targetOccurrence : targetOccurrences) {
            LocalDate occurrenceDate = targetOccurrence.toLocalDate();
            if (taskRepository.existsUserRemovedOccurrenceByTaskSeriesIdAndDate(
                    series.getSeriesId(), userId, occurrenceDate)) {
                continue;
            }
            List<Task> sameDateOccurrences = existingByDate.getOrDefault(occurrenceDate, List.of());
            Task task = sameDateOccurrences.stream()
                    .filter(candidate -> !candidate.isCompleted())
                    .filter(candidate -> candidate.getSkipReason() != TaskSkipReason.USER)
                    .min(Comparator.comparing((Task candidate) ->
                                    !targetOccurrence.equals(candidate.getSeriesOccurrenceAt()))
                            .thenComparing(Task::isSkipped))
                    .orElse(null);
            if (task == null) continue;

            List<Task> duplicateOccurrences = sameDateOccurrences.stream()
                    .filter(candidate -> candidate != task)
                    .filter(candidate -> !candidate.isCompleted())
                    .filter(candidate -> candidate.getSkipReason() != TaskSkipReason.USER)
                    .filter(candidate -> !candidate.isSkipped())
                    .toList();
            duplicateOccurrences.forEach(candidate -> {
                candidate.setSkipped(true);
                candidate.setSkipReason(TaskSkipReason.SERIES_CHANGED);
            });
            taskRepository.saveAll(duplicateOccurrences);
            task.setSkipped(false);
            task.setSkipReason(null);
            taskRepository.save(task);
            UpdateTaskRequest update = new UpdateTaskRequest();
            update.setScheduledPerformDateTime(targetOccurrence.toString());
            update.setTimeZone(series.getTimeZone());
            taskService.updateTask(task.getTaskId(), update, userId).ifPresent(updated -> {
                updated.setSeriesOccurrenceAt(targetOccurrence);
                taskRepository.save(updated);
            });
        }
    }

    private void copySeriesSubtasks(TaskSeries series, Task occurrence, String userId) {
        if (!series.isRepeatSubtasks() || occurrence.getSeriesOccurrenceAt().equals(series.getStartDateTime())) return;
        if (!taskService.getSubtasks(occurrence.getTaskId(), userId).isEmpty()) return;
        taskRepository.findByTaskSeriesIdAndSeriesOccurrenceAt(series.getSeriesId(), series.getStartDateTime())
                .ifPresent(template -> taskService.getSubtasks(template.getTaskId(), userId).forEach(subtask -> {
                    NewTaskRequest copy = new NewTaskRequest();
                    copy.setParentId(occurrence.getTaskId());
                    copy.setName(subtask.getName());
                    copy.setDescription(subtask.getDescription());
                    copy.setTag(subtask.getTag());
                    copy.setImportance(subtask.getImportance());
                    copy.setCalendarId(occurrence.getCalendarId());
                    taskService.createTaskFromSeries(copy, userId);
                }));
    }

    private void attachOccurrence(Task task, TaskSeries series, LocalDateTime occurrenceDate) {
        task.setTaskSeriesId(series.getSeriesId());
        task.setSeriesOccurrenceAt(occurrenceDate);
        taskRepository.save(task);
    }

    private void skipFutureOccurrences(String seriesId, TaskSkipReason reason) {
        skipOccurrencesAfter(seriesId, LocalDateTime.now(), reason);
    }

    private void skipOccurrencesAfter(String seriesId, LocalDateTime boundary, TaskSkipReason reason) {
        List<Task> futureOccurrences = taskRepository.findAllByTaskSeriesIdAndSeriesOccurrenceAtAfter(seriesId, boundary);
        futureOccurrences.stream()
                .filter(task -> !task.isCompleted() && !task.isSkipped())
                .forEach(task -> {
                    task.setSkipped(true);
                    task.setSkipReason(reason);
                });
        taskRepository.saveAll(futureOccurrences);
    }

    private void validateRule(TaskRecurrenceFrequency frequency,
                              LocalDate endDate,
                              Integer interval,
                              TaskRecurrenceUnit unit,
                              String timeZone,
                              List<DayOfWeek> daysOfWeek,
                              String startDateTime) {
        if (frequency == null) {
            throw new IllegalArgumentException("A recurrence frequency is required.");
        }

        LocalDateTime start;
        try {
            start = LocalDateTime.parse(startDateTime);
        } catch (DateTimeParseException | NullPointerException exception) {
            throw new IllegalArgumentException("A recurring task needs a scheduled date and time.", exception);
        }
        if (endDate != null && endDate.isBefore(start.toLocalDate())) {
            throw new IllegalArgumentException("A recurring task must end on or after its start date.");
        }
        if (frequency == TaskRecurrenceFrequency.CUSTOM
                && (interval == null || interval < 1 || interval > 999 || unit == null)) {
            throw new IllegalArgumentException("A custom recurrence needs an interval between 1 and 999 and a unit.");
        }
        if (daysOfWeek != null && !daysOfWeek.isEmpty()) {
            if (frequency != TaskRecurrenceFrequency.CUSTOM || unit != TaskRecurrenceUnit.WEEKS) {
                throw new IllegalArgumentException("Selected weekdays require a recurrence counted in weeks.");
            }
            if (daysOfWeek.stream().anyMatch(day -> day == null)
                    || daysOfWeek.stream().distinct().count() != daysOfWeek.size()) {
                throw new IllegalArgumentException("Custom recurrence weekdays must be unique and valid.");
            }
        }
        try {
            ZoneId.of(normalizeTimeZone(timeZone));
        } catch (DateTimeException exception) {
            throw new IllegalArgumentException("The task time zone is invalid.", exception);
        }
    }

    private String normalizeTimeZone(String timeZone) {
        return timeZone == null || timeZone.isBlank() ? ZoneId.systemDefault().getId() : timeZone;
    }

    private String normalizeSeriesName(String name) {
        String normalized = name == null ? null : name.trim();
        if (normalized == null || normalized.isBlank()) {
            throw new IllegalArgumentException("Task name is required.");
        }
        if (normalized.length() > 255) {
            throw new IllegalArgumentException("Task name must be 255 characters or fewer.");
        }
        return normalized;
    }

    private void validateImportance(Integer importance) {
        if (importance != null && (importance < 0 || importance > 10)) {
            throw new IllegalArgumentException("Task priority must be between 0 and 10.");
        }
    }

    private TaskSeriesResponse toResponse(TaskSeries series, String userId) {
        return new TaskSeriesResponse(
                series.getSeriesId(), series.getName(), series.getDescription(), series.getTag(),
                series.getImportance(), series.getMentalThreadId(), series.getProjectId(), series.getStartDateTime(),
                series.getRecurrenceFrequency(), series.getRecurrenceEndDate(), series.getRecurrenceInterval(),
                series.getRecurrenceUnit(), TaskRecurrenceDays.decode(series.getRecurrenceDaysOfWeek()),
                series.getTimeZone(), series.getReminderMinutesBefore(), series.isActive(),
                series.getCreatedAt(), series.getUpdatedAt(),
                statTaskLinkService.isStatLinkedSeries(series.getSeriesId(), series.getName(), userId),
                series.getCalendarId(), series.isRepeatSubtasks());
    }
}
