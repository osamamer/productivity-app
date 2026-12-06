package org.osama.task;


import lombok.extern.slf4j.Slf4j;
import org.osama.exceptions.ResourceNotFoundException;
import org.osama.mentalthread.MentalThread;
import org.osama.mentalthread.MentalThreadRepository;
import org.osama.mentalthread.MentalThreadStatus;
import org.osama.pomodoro.Pomodoro;
import org.osama.pomodoro.PomodoroRepository;
import org.osama.project.ProjectService;
import org.osama.reminder.NotificationType;
import org.osama.reminder.Reminder;
import org.osama.reminder.ReminderRepository;
import org.osama.requests.UpdateTaskRequest;
import org.osama.requests.NewTaskRequest;
import org.osama.scheduling.ScheduledJob;
import org.osama.scheduling.ScheduledJobRepository;
import org.osama.session.task.TaskSession;
import org.osama.session.task.TaskSessionRepository;
import org.osama.stat.StatTaskLinkService;
import org.osama.taskgroup.TaskGroupService;
import org.osama.task.events.TasksDeletedEvent;
import org.osama.task.recurrence.TaskSeriesRepository;
import org.osama.task.recurrence.TaskRecurrenceFrequency;
import org.osama.task.recurrence.TaskSeries;
import org.osama.calendar.CalendarService;
import org.osama.user.User;
import org.osama.user.UserRepository;
import org.osama.task.events.TasksRestoredEvent;
import jakarta.persistence.EntityManager;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.DateTimeException;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.*;
import java.util.stream.Collectors;

@Service
@Slf4j
public class TaskService {
    private static final int MAX_PAGED_TASK_LIMIT = 100;
    private static final int MAX_REMINDER_MINUTES = 8 * 7 * 24 * 60;

    private final TaskRepository taskRepository;
    private final TaskSessionRepository taskSessionRepository;
    private final UserRepository userRepository;
    private final MentalThreadRepository mentalThreadRepository;
    private final TaskGroupService taskGroupService;
    private final StatTaskLinkService statTaskLinkService;
    private final TaskSeriesRepository taskSeriesRepository;
    private final ReminderRepository reminderRepository;
    private final PomodoroRepository pomodoroRepository;
    private final ScheduledJobRepository scheduledJobRepository;
    private final ProjectService projectService;
    private final ApplicationEventPublisher eventPublisher;
    private final NamedParameterJdbcTemplate jdbcTemplate;
    private final EntityManager entityManager;
    private final CalendarService calendarService;

    public TaskService(TaskRepository taskRepository, TaskSessionRepository taskSessionRepository,
                       UserRepository userRepository, MentalThreadRepository mentalThreadRepository,
                       TaskGroupService taskGroupService, StatTaskLinkService statTaskLinkService,
                       TaskSeriesRepository taskSeriesRepository, ReminderRepository reminderRepository,
                       PomodoroRepository pomodoroRepository, ScheduledJobRepository scheduledJobRepository,
                       ProjectService projectService, ApplicationEventPublisher eventPublisher,
                       NamedParameterJdbcTemplate jdbcTemplate, EntityManager entityManager,
                       CalendarService calendarService) {
        this.taskRepository = taskRepository;
        this.taskSessionRepository = taskSessionRepository;
        this.userRepository = userRepository;
        this.mentalThreadRepository = mentalThreadRepository;
        this.taskGroupService = taskGroupService;
        this.statTaskLinkService = statTaskLinkService;
        this.taskSeriesRepository = taskSeriesRepository;
        this.reminderRepository = reminderRepository;
        this.pomodoroRepository = pomodoroRepository;
        this.scheduledJobRepository = scheduledJobRepository;
        this.projectService = projectService;
        this.eventPublisher = eventPublisher;
        this.jdbcTemplate = jdbcTemplate;
        this.entityManager = entityManager;
        this.calendarService = calendarService;
    }

    public List<Task> findTasks(TaskQuery query) {
        Specification<Task> spec = TaskSpecifications.matchesQuery(query);

        List<Task> tasks = taskRepository.findAll(spec, taskSort(query));
        attachReminderMinutes(tasks, query.getUserId());
        return tasks;
    }

    public List<Task> findTasks(TaskQuery query, int limit, int offset) {
        if (limit < 1 || limit > MAX_PAGED_TASK_LIMIT) {
            throw new IllegalArgumentException("Task query limit must be between 1 and " + MAX_PAGED_TASK_LIMIT + ".");
        }
        if (offset < 0 || offset % limit != 0) {
            throw new IllegalArgumentException("Task query offset must be a non-negative multiple of the limit.");
        }

        Specification<Task> spec = TaskSpecifications.matchesQuery(query);
        List<Task> tasks = taskRepository.findAll(
                spec,
                PageRequest.of(offset / limit, limit, taskSort(query))
        ).getContent();
        attachReminderMinutes(tasks, query.getUserId());
        return tasks;
    }

    @Transactional(readOnly = true)
    public List<TaskPageTaskDto> findTaskPageTasks(TaskQuery query, Integer limit, Integer offset) {
        List<Task> tasks = limit == null
                ? findTasks(query)
                : findTasks(query, limit, offset == null ? 0 : offset);
        if (tasks.isEmpty()) return List.of();

        List<String> taskIds = tasks.stream().map(Task::getTaskId).toList();
        Map<String, List<TaskSession>> sessionsByTaskId = taskSessionRepository
                .findAllByAssociatedTaskIdIn(taskIds)
                .stream()
                .collect(Collectors.groupingBy(TaskSession::getAssociatedTaskId));
        LocalDateTime now = LocalDateTime.now();
        LocalDate today = now.toLocalDate();

        return tasks.stream()
                .map(task -> new TaskPageTaskDto(
                        task,
                        TaskPomodoroStatsCalculator.calculate(
                                task.getTaskId(),
                                sessionsByTaskId.getOrDefault(task.getTaskId(), List.of()),
                                today,
                                now
                        )
                ))
                .toList();
    }

    private Sort taskSort(TaskQuery query) {
        if (query.getPeriod() == TaskQuery.DatePeriod.FUTURE) {
            return Sort.by(
                    Sort.Order.asc("scheduledPerformDateTime"),
                    Sort.Order.asc("completed"),
                    Sort.Order.desc("importance"),
                    Sort.Order.asc("taskId")
            );
        }
        if (query.getPeriod() == TaskQuery.DatePeriod.PAST) {
            return Sort.by(
                    Sort.Order.desc("scheduledPerformDateTime"),
                    Sort.Order.asc("completed"),
                    Sort.Order.desc("importance"),
                    Sort.Order.asc("taskId")
            );
        }
        return Sort.by(
                Sort.Order.asc("displayOrder"),
                Sort.Order.asc("completed"),
                Sort.Order.desc("importance"),
                Sort.Order.desc("creationDateTime"),
                Sort.Order.asc("taskId")
        );
    }

    public Optional<Task> getTask(String taskId) {
        return taskRepository.findTaskByTaskId(taskId)
                .filter(task -> !task.isSkipped())
                .map(this::attachReminderMinutes);
    }

    public Optional<Task> getTaskForUser(String taskId, String userId) {
        return taskRepository.findTaskByTaskIdAndUserId(taskId, userId)
                .filter(task -> !task.isSkipped())
                .map(this::attachReminderMinutes);
    }

    public Task getTaskForUserOrThrow(String taskId, String userId) {
        return getTaskForUser(taskId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Task not found: " + taskId));
    }

    public List<Task> getSubtasks(String parentTaskId, String userId) {
        List<Task> subtasks = taskRepository
                .findAllByUserIdAndParentIdOrderByDisplayOrderAscCreationDateTimeAscTaskIdAsc(userId, parentTaskId)
                .stream()
                .filter(task -> !task.isSkipped())
                .toList();
        attachReminderMinutes(subtasks, userId);
        return subtasks;
    }

    /**
     * Reparents existing tasks as one atomic operation. The same operation is
     * used for grouping tasks under a newly-created parent and can later move
     * tasks under an existing parent or detach them with a null parentId.
     */
    @Transactional
    public List<Task> moveTasksToParent(List<String> taskIds, String parentId, String userId) {
        List<String> normalizedTaskIds = normalizeTaskIds(taskIds);
        String normalizedParentId = normalizeOptionalId(parentId);
        Set<String> taskIdSet = new LinkedHashSet<>(normalizedTaskIds);

        List<Task> tasks = taskRepository.findAllByTaskIdInAndUserId(normalizedTaskIds, userId);
        if (tasks.size() != normalizedTaskIds.size()) {
            throw new IllegalArgumentException("All tasks must belong to the current user.");
        }

        Map<String, Task> tasksById = tasks.stream()
                .collect(Collectors.toMap(Task::getTaskId, task -> task));
        if (tasks.stream().anyMatch(Task::isSkipped)) {
            throw new IllegalArgumentException("Skipped tasks cannot be moved.");
        }
        if (tasks.stream().anyMatch(task -> task.getTaskSeriesId() != null)) {
            throw new IllegalArgumentException("Recurring tasks cannot be moved as subtasks.");
        }

        if (normalizedParentId != null) {
            Task parent = taskRepository.findTaskByTaskIdAndUserId(normalizedParentId, userId)
                    .filter(task -> !task.isSkipped())
                    .orElseThrow(() -> new IllegalArgumentException("Parent task not found: " + normalizedParentId));
            if (taskIdSet.contains(parent.getTaskId())) {
                throw new IllegalArgumentException("A task cannot be its own parent.");
            }
            validateParentMoveDoesNotCreateCycle(taskIdSet, normalizedParentId, userId);
        }

        int nextDisplayOrder = nextDisplayOrder(userId, normalizedParentId);
        List<Task> movedTasks = normalizedTaskIds.stream()
                .map(tasksById::get)
                .toList();
        for (int index = 0; index < movedTasks.size(); index++) {
            Task task = movedTasks.get(index);
            task.setParentId(normalizedParentId);
            task.setDisplayOrder(nextDisplayOrder + index);
        }
        taskRepository.saveAll(movedTasks);
        attachReminderMinutes(movedTasks, userId);
        log.info("Tasks moved to parent: userId={} parentTaskId={} taskCount={} taskIds={}",
                userId, normalizedParentId, movedTasks.size(), normalizedTaskIds);
        return movedTasks;
    }

    private List<String> normalizeTaskIds(List<String> taskIds) {
        if (taskIds == null || taskIds.isEmpty()) {
            throw new IllegalArgumentException("At least one task ID is required.");
        }

        List<String> normalizedTaskIds = taskIds.stream()
                .map(taskId -> taskId == null ? null : taskId.trim())
                .toList();
        if (normalizedTaskIds.stream().anyMatch(taskId -> taskId == null || taskId.isBlank())) {
            throw new IllegalArgumentException("Task IDs must not be blank.");
        }
        if (normalizedTaskIds.size() != new HashSet<>(normalizedTaskIds).size()) {
            throw new IllegalArgumentException("Task IDs must be unique.");
        }
        return normalizedTaskIds;
    }

    private void validateParentMoveDoesNotCreateCycle(Set<String> movedTaskIds, String parentId, String userId) {
        Map<String, Task> tasksById = taskRepository.findAllByUserId(userId).stream()
                .collect(Collectors.toMap(Task::getTaskId, task -> task));
        Set<String> visited = new HashSet<>();
        String ancestorId = parentId;
        while (ancestorId != null && visited.add(ancestorId)) {
            if (movedTaskIds.contains(ancestorId)) {
                throw new IllegalArgumentException("A task cannot be moved below one of its own subtasks.");
            }
            Task ancestor = tasksById.get(ancestorId);
            ancestorId = ancestor == null ? null : ancestor.getParentId();
        }
    }

    @Transactional(readOnly = true)
    public TaskPomodoroStatsResponse getPomodoroStats(String taskId, String userId) {
        Task task = getTaskForUserOrThrow(taskId, userId);
        List<String> relatedTaskIds = statTaskLinkService.focusHistoryTaskIds(task, userId);
        LocalDateTime now = LocalDateTime.now();
        return TaskPomodoroStatsCalculator.calculate(
                taskId,
                taskSessionRepository.findAllByAssociatedTaskIdIn(relatedTaskIds),
                now.toLocalDate(),
                now
        );
    }

    @Transactional(readOnly = true)
    public Map<LocalDate, Long> getPomodoroFocusTimeForSeries(String seriesId,
                                                               LocalDate from,
                                                               LocalDate to,
                                                               String userId) {
        List<Task> occurrences = taskRepository
                .findAllByTaskSeriesIdAndUserIdAndSeriesOccurrenceAtGreaterThanEqualAndSeriesOccurrenceAtLessThanOrderBySeriesOccurrenceAtAsc(
                        seriesId, userId, from.atStartOfDay(), to.plusDays(1).atStartOfDay());
        if (occurrences.isEmpty()) return Map.of();

        Map<String, LocalDate> occurrenceDates = new HashMap<>();
        Map<LocalDate, Long> focusByDate = new TreeMap<>();
        for (Task occurrence : occurrences) {
            LocalDate occurrenceDate = occurrence.getSeriesOccurrenceAt().toLocalDate();
            occurrenceDates.put(occurrence.getTaskId(), occurrenceDate);
            focusByDate.putIfAbsent(occurrenceDate, 0L);
        }

        LocalDateTime now = LocalDateTime.now();
        taskSessionRepository.findAllByAssociatedTaskIdIn(occurrenceDates.keySet()).stream()
                .filter(TaskSession::isPomodoro)
                .forEach(session -> {
                    LocalDate occurrenceDate = occurrenceDates.get(session.getAssociatedTaskId());
                    if (occurrenceDate != null) {
                        focusByDate.merge(occurrenceDate,
                                TaskPomodoroStatsCalculator.focusSeconds(session, now), Long::sum);
                    }
                });

        return focusByDate;
    }

    @Transactional(readOnly = true)
    public Map<LocalDate, Long> getPomodoroFocusTimeForTaskName(String taskName,
                                                                 LocalDate from,
                                                                 LocalDate to,
                                                                 String userId,
                                                                 String excludedSeriesId) {
        return taskName == null
                ? Map.of()
                : getPomodoroFocusTimeForTaskNames(List.of(taskName), from, to, userId, excludedSeriesId);
    }

    public Map<LocalDate, Long> getPomodoroFocusTimeForTaskNames(Collection<String> taskNames,
                                                                  LocalDate from,
                                                                  LocalDate to,
                                                                  String userId,
                                                                  String excludedSeriesId) {
        if (taskNames == null || taskNames.isEmpty()) return Map.of();

        Set<String> taskIds = new HashSet<>();
        for (String taskName : taskNames) {
            if (taskName == null || taskName.isBlank()) continue;
            taskRepository.findAllByUserIdAndNameIgnoreCase(userId, taskName.trim()).stream()
                    .filter(task -> excludedSeriesId == null || !excludedSeriesId.equals(task.getTaskSeriesId()))
                    .map(Task::getTaskId)
                    .forEach(taskIds::add);
        }
        if (taskIds.isEmpty()) return Map.of();

        Map<LocalDate, Long> focusByDate = new TreeMap<>();
        LocalDateTime now = LocalDateTime.now();
        taskSessionRepository
                .findAllByAssociatedTaskIdInAndPomodoroIsTrueAndStartTimeGreaterThanEqualAndStartTimeLessThan(
                        taskIds, from.atStartOfDay(), to.plusDays(1).atStartOfDay())
                .forEach(session -> focusByDate.merge(
                        session.getStartTime().toLocalDate(),
                        TaskPomodoroStatsCalculator.focusSeconds(session, now),
                        Long::sum));
        return focusByDate;
    }

    @Transactional(readOnly = true)
    public TodayFocusSummaryResponse getTodayFocusSummary(String userId, LocalDate date) {
        List<String> taskIds = taskRepository.findAllByUserId(userId).stream()
                .map(Task::getTaskId)
                .toList();
        if (taskIds.isEmpty()) {
            return new TodayFocusSummaryResponse(date, 0);
        }

        LocalDateTime now = LocalDateTime.now();
        long totalFocusSeconds = taskSessionRepository.findAllByAssociatedTaskIdIn(taskIds).stream()
                .filter(TaskSession::isPomodoro)
                .filter(session -> session.getStartTime() != null
                        && date.equals(session.getStartTime().toLocalDate()))
                .mapToLong(session -> TaskPomodoroStatsCalculator.focusSeconds(session, now))
                .sum();

        return new TodayFocusSummaryResponse(date, totalFocusSeconds);
    }

    public Duration getAccumulatedTime(String taskId) {
        Duration totalDuration = Duration.ZERO;
        List<TaskSession> taskSessionList = taskSessionRepository.findAllByAssociatedTaskId(taskId);
        for (TaskSession taskSession : taskSessionList) {
            totalDuration = totalDuration.plus(taskSession.getTotalSessionTime());
        }
        return totalDuration;
    }

    @Transactional
    public Task createTask(NewTaskRequest request, String userId) {
        return createTaskInternal(request, userId, false, true);
    }

    @Transactional
    public Task createTaskFromSeries(NewTaskRequest request, String userId) {
        return createTaskInternal(request, userId, true, false);
    }

    private static void countPostponement(Task task, LocalDateTime requested) {
        LocalDateTime planned = task.getScheduledPerformDateTime();
        if (planned != null && task.getTaskSeriesId() == null && !task.isCompleted()
                && requested.toLocalDate().isAfter(planned.toLocalDate())) {
            task.setPostponedCount(task.getPostponedCount() + 1);
        }
    }

    @Transactional
    public List<Task> moveTaskGroupToToday(String groupId, String userId) {
        LocalDateTime now = LocalDateTime.now();
        LocalDate today = now.toLocalDate();
        List<Task> updatedTasks = new ArrayList<>();

        taskGroupService.getGroupTasks(groupId, userId).forEach(task -> {
            LocalDate previousTaskDate = taskDate(task);
            LocalDate previousCompletionDate = task.getCompletionDateTime() == null
                    ? null : task.getCompletionDateTime().toLocalDate();
            boolean wasCompleted = task.isCompleted();
            task.setScheduledPerformDateTime(task.getScheduledPerformDateTime() == null
                    ? now
                    : LocalDateTime.of(today, task.getScheduledPerformDateTime().toLocalTime()));

            Task savedTask = taskRepository.save(task);
            Integer reminderMinutesBefore = findTaskReminder(savedTask.getTaskId())
                    .map(Reminder::getMinutesBefore)
                    .orElse(null);
            replaceTaskReminder(savedTask, reminderMinutesBefore, savedTask.getUser());
            synchronizeTaskReminderCompletion(savedTask, wasCompleted);
            statTaskLinkService.synchronizeTaskSchedule(savedTask, previousTaskDate, userId);
            if (savedTask.isCompleted()) {
                statTaskLinkService.synchronizeTaskCompletion(savedTask, userId, previousCompletionDate);
            }
            savedTask.setStatLinked(statTaskLinkService.isStatLinkedTask(savedTask, userId));
            updatedTasks.add(savedTask);
        });

        log.info("Task group moved to today: userId={} groupId={} taskCount={}",
                userId, groupId, updatedTasks.size());
        return updatedTasks;
    }

    private Task createTaskInternal(NewTaskRequest request, String userId, boolean allowClosedMentalThread,
                                    boolean prependToTaskOrder) {
        // Validate required field
        if (request.getName() == null || request.getName().isBlank()) {
            throw new IllegalArgumentException("Task name is required");
        }

        User user = userRepository.findUserById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found: " + userId));

        String requestedParentId = request.getParentId();
        String parentId = requestedParentId != null && requestedParentId.isBlank()
                ? null
                : requestedParentId;
        if (parentId != null) {
            String validatedParentId = parentId;
            taskRepository.findTaskByTaskIdAndUserId(validatedParentId, userId)
                    .orElseThrow(() -> new IllegalArgumentException("Parent task not found: " + validatedParentId));
        }

        String mentalThreadId = normalizeOptionalId(request.getMentalThreadId());
        MentalThread mentalThread = null;
        if (mentalThreadId != null) {
            mentalThread = mentalThreadRepository.findByIdAndUserId(mentalThreadId, userId)
                    .orElseThrow(() -> new IllegalArgumentException("Mental thread not found: " + mentalThreadId));
            if (!allowClosedMentalThread && mentalThread.getStatus() != MentalThreadStatus.OPEN) {
                throw new IllegalArgumentException("Tasks can only be added to an open mental thread.");
            }
        }

        String projectId = normalizeOptionalId(request.getProjectId());
        String checkpointId = normalizeOptionalId(request.getCheckpointId());
        if (checkpointId != null) {
            projectId = projectService.requireOwnedCheckpoint(checkpointId, userId).getProjectId();
        } else if (projectId != null) {
            projectService.requireOwnedProject(projectId, userId);
        }

        Task task = new Task();
        task.setTaskId(UUID.randomUUID().toString());
        task.setName(request.getName());

        // Optional fields with null checks
        task.setDescription(request.getDescription()); // null is fine for description
        task.setTimeZone(normalizeTimeZone(request.getTimeZone()));

        // Thread next actions stay unscheduled until the user chooses a date.
        if (request.getScheduledPerformDateTime() != null && !request.getScheduledPerformDateTime().isBlank()) {
            try {
                task.setScheduledPerformDateTime(LocalDateTime.parse(request.getScheduledPerformDateTime()));
            } catch (DateTimeParseException e) {
                log.warn("Task creation rejected because scheduledPerformDateTime is invalid: value={}",
                        request.getScheduledPerformDateTime(), e);
                throw new IllegalArgumentException("Invalid datetime format. Use ISO format: 2024-01-20T10:30:00", e);
            }
        }

        task.setScheduledEndDate(TaskDateWindow.endFor(task, request.getScheduledEndDate()));
        task.setParentId(parentId); // null is fine for main tasks
        task.setProjectId(projectId); // null is fine
        task.setCheckpointId(checkpointId);
        task.setTag(request.getTag()); // null is fine
        task.setImportance(request.getImportance()); // primitive int defaults to 0
        if (mentalThread == null) {
            if (prependToTaskOrder && parentId == null) {
                prependTaskOrder(userId, null);
                task.setDisplayOrder(0);
            } else {
                // Series expansion may create many rows in one request. Appending
                // avoids rewriting the full task order for every occurrence.
                task.setDisplayOrder(nextDisplayOrder(userId, parentId));
            }
        } else {
            task.setDisplayOrder(nextDisplayOrder(userId, parentId));
        }
        task.setMentalThreadId(mentalThreadId);
        task.setCompleted(false);
        task.setSkipped(false);
        task.setSkipReason(null);
        task.setCreationDateTime(LocalDateTime.now());
        task.setUser(user);
        task.setCalendarId(calendarService.resolveCalendarId(request.getCalendarId(), userId));

        Task savedTask = taskRepository.save(task);
        replaceTaskReminder(savedTask, requestedReminderMinutes(request), user);
        if (mentalThread != null) {
            taskGroupService.addTaskToDefaultMentalThreadGroup(savedTask, mentalThread, userId);
        }
        log.info("Task created: userId={} taskId={} parentTaskId={} mentalThreadId={} projectId={} calendarId={}",
                userId, savedTask.getTaskId(), savedTask.getParentId(), savedTask.getMentalThreadId(),
                savedTask.getProjectId(), savedTask.getCalendarId());
        return savedTask;
    }

    @Transactional
    public Optional<Task> updateTask(String taskId, UpdateTaskRequest request, String userId) {
        Optional<Task> existingTask = taskRepository.findTaskByTaskIdAndUserId(taskId, userId)
                .filter(task -> !task.isSkipped());
        if (existingTask.isEmpty()) {
            log.warn("Task update ignored: taskId={} was not found", taskId);
            return Optional.empty();
        }

        Task task = existingTask.get();
        boolean wasCompleted = task.isCompleted();
        LocalDate previousCompletionDate = task.getCompletionDateTime() == null
                ? null : task.getCompletionDateTime().toLocalDate();
        Optional<Reminder> existingReminder = findTaskReminder(taskId);
        LocalDate previousTaskDate = taskDate(task);
        boolean scheduleChanged = request.getScheduledPerformDateTime() != null;
        boolean timeZoneChanged = request.getTimeZone() != null;
        List<String> changedFields = new ArrayList<>();
        if (request.isCalendarIdPresent() && request.getCalendarId() != null
                && !request.getCalendarId().isBlank()) {
            String calendarId = calendarService.resolveCalendarId(request.getCalendarId(), userId);
            String calendarScope = request.getCalendarScope();
            if (calendarScope != null && !calendarScope.isBlank()
                    && !calendarScope.equalsIgnoreCase("occurrence")
                    && !calendarScope.equalsIgnoreCase("series")) {
                throw new IllegalArgumentException("Calendar scope must be occurrence or series.");
            }
            if (task.getTaskSeriesId() != null && !"occurrence".equalsIgnoreCase(calendarScope)) {
                taskSeriesRepository.findBySeriesIdAndUserId(task.getTaskSeriesId(), userId).ifPresent(series -> {
                    series.setCalendarId(calendarId);
                    taskSeriesRepository.save(series);
                });
                taskRepository.updateCalendarForSeries(task.getTaskSeriesId(), userId, calendarId);
                taskRepository.findAllByTaskSeriesIdAndUserIdOrderBySeriesOccurrenceAtAsc(
                                task.getTaskSeriesId(), userId)
                        .forEach(occurrence -> occurrence.setCalendarId(calendarId));
            } else {
                task.setCalendarId(calendarId);
            }
            changedFields.add("calendarId");
            changedFields.add("calendarScope:" + (task.getTaskSeriesId() != null
                    && !"occurrence".equalsIgnoreCase(calendarScope) ? "series" : "occurrence"));
        }
        if (request.getName() != null) {
            task.setName(request.getName());
            changedFields.add("name");
        }
        if (request.getDescription() != null) {
            task.setDescription(request.getDescription());
            changedFields.add("description");
        }
        if (request.getCompleted() != null) {
            task.setCompleted(request.getCompleted());
            changedFields.add("completed");
            if (request.getCompleted()) {
                task.setCompletionDateTime(LocalDateTime.now());
            } else {
                task.setCompletionDateTime(null);
            }
        }
        if (request.getTag() != null) {
            task.setTag(request.getTag());
            changedFields.add("tag");
        }
        if (request.getImportance() != null) {
            task.setImportance(request.getImportance());
            changedFields.add("importance");
        }
        if (request.isProjectIdPresent()) {
            String projectId = normalizeOptionalId(request.getProjectId());
            if (projectId != null) {
                projectService.requireOwnedProject(projectId, userId);
            }
            if (!Objects.equals(projectId, task.getProjectId())) task.setCheckpointId(null);
            task.setProjectId(projectId);
            changedFields.add("projectId");
        }
        if (request.isCheckpointIdPresent()) {
            String checkpointId = normalizeOptionalId(request.getCheckpointId());
            if (checkpointId != null) {
                task.setProjectId(projectService.requireOwnedCheckpoint(checkpointId, userId).getProjectId());
            }
            task.setCheckpointId(checkpointId);
            changedFields.add("checkpointId");
        }
        if (request.getScheduledPerformDateTime() != null) {
            String requestedDateTime = request.getScheduledPerformDateTime().trim();
            if (requestedDateTime.isBlank()) {
                task.setScheduledPerformDateTime(null);
            } else {
                try {
                    LocalDateTime requested = LocalDateTime.parse(requestedDateTime);
                    countPostponement(task, requested);
                    task.setScheduledPerformDateTime(requested);
                } catch (DateTimeParseException e) {
                    log.warn("Task update rejected because scheduledPerformDateTime is invalid: taskId={} value={}",
                            taskId, requestedDateTime, e);
                    throw new IllegalArgumentException(
                            "Invalid datetime format. Use ISO format: 2024-01-20T10:30:00", e);
                }
            }
            changedFields.add("scheduledPerformDateTime");
        }
        if (request.isScheduledEndDatePresent()) {
            task.setScheduledEndDate(TaskDateWindow.endFor(task, request.getScheduledEndDate()));
            changedFields.add("scheduledEndDate");
        } else if (scheduleChanged && task.getScheduledEndDate() != null) {
            task.setScheduledEndDate(null);
            changedFields.add("scheduledEndDate");
        }
        if (request.getTimeZone() != null) {
            task.setTimeZone(normalizeTimeZone(request.getTimeZone()));
            changedFields.add("timeZone");
        }

        Task savedTask = taskRepository.save(task);
        if (request.isReminderMinutesBeforePresent() || scheduleChanged || timeZoneChanged) {
            Integer minutesBefore = request.isReminderMinutesBeforePresent()
                    ? requestedReminderMinutes(request.getReminderMinutesBefore())
                    : existingReminder.map(Reminder::getMinutesBefore).orElse(null);
            replaceTaskReminder(savedTask, minutesBefore, task.getUser());
        } else if (existingReminder.isPresent() && request.getName() != null) {
            Reminder reminder = existingReminder.get();
            reminder.setTitle(savedTask.getName());
            reminderRepository.save(reminder);
            savedTask.setReminderMinutesBefore(reminder.getMinutesBefore());
        } else {
            savedTask.setReminderMinutesBefore(existingReminder.map(Reminder::getMinutesBefore).orElse(null));
        }
        synchronizeTaskReminderCompletion(savedTask, wasCompleted);
        if (scheduleChanged) {
            statTaskLinkService.synchronizeTaskSchedule(savedTask, previousTaskDate, userId);
        }
        if (request.getCompleted() != null || (scheduleChanged && savedTask.isCompleted())) {
            // Schedule migration happens before this state write so a
            // completion change in the same request wins at the new date.
            statTaskLinkService.synchronizeTaskCompletion(savedTask, userId, previousCompletionDate);
        }
        savedTask.setStatLinked(statTaskLinkService.isStatLinkedTask(savedTask, userId));
        log.info("Task updated: userId={} taskId={} changedFields={}",
                task.getUserId(), savedTask.getTaskId(), changedFields);
        return Optional.of(savedTask);
    }

    private Integer requestedReminderMinutes(NewTaskRequest request) {
        if (!request.isReminderMinutesBeforePresent()) return null;
        return requestedReminderMinutes(request.getReminderMinutesBefore());
    }

    private Integer requestedReminderMinutes(Integer minutesBefore) {
        if (minutesBefore != null && (minutesBefore < 0 || minutesBefore > MAX_REMINDER_MINUTES)) {
            throw new IllegalArgumentException("Reminder must be between the task time and eight weeks before it.");
        }
        return minutesBefore;
    }

    private void replaceTaskReminder(Task task, Integer minutesBefore, User user) {
        reminderRepository.findByTaskIdAndNotificationType(task.getTaskId(), NotificationType.TASK_REMINDER)
                .ifPresent(reminder -> {
                    reminderRepository.softDeleteByTaskIdAndNotificationType(
                            reminder.getTaskId(), NotificationType.TASK_REMINDER, user.getId());
                    reminderRepository.flush();
                });

        if (minutesBefore == null || task.getScheduledPerformDateTime() == null) {
            task.setReminderMinutesBefore(null);
            return;
        }

        Reminder reminder = new Reminder();
        reminder.setReminderId(UUID.randomUUID().toString());
        reminder.setTaskId(task.getTaskId());
        Instant taskDateTime = taskDateTime(task);
        reminder.setDateTime(taskDateTime.minusSeconds(minutesBefore.longValue() * 60));
        reminder.setRepeat(0);
        reminder.setNotificationType(NotificationType.TASK_REMINDER);
        reminder.setTitle(task.getName());
        reminder.setBody("Task reminder");
        reminder.setTargetUrl("/tasks");
        reminder.setMinutesBefore(minutesBefore);
        reminder.setUser(user);
        Instant now = Instant.now();
        if (!taskDateTime.isAfter(now) || task.isCompleted()) {
            reminder.setAcknowledgedAt(now);
        }
        reminderRepository.save(reminder);
        task.setReminderMinutesBefore(minutesBefore);
    }

    private void synchronizeTaskReminderCompletion(Task task, boolean wasCompleted) {
        Optional<Reminder> taskReminder = findTaskReminder(task.getTaskId());
        if (task.isCompleted()) {
            taskReminder.ifPresent(reminder -> {
                if (reminder.getAcknowledgedAt() == null) {
                    reminder.setAcknowledgedAt(Instant.now());
                    reminderRepository.save(reminder);
                }
            });
            return;
        }

        if (!wasCompleted || task.getScheduledPerformDateTime() == null) return;

        Instant now = Instant.now();
        taskReminder.filter(reminder -> taskDateTime(task).isAfter(now) && reminder.getDateTime().isAfter(now))
                .ifPresent(reminder -> {
                    reminder.setAcknowledgedAt(null);
                    reminder.setDispatchedAt(null);
                    reminderRepository.save(reminder);
                });
    }

    private Instant taskDateTime(Task task) {
        return task.getScheduledPerformDateTime()
                .atZone(ZoneId.of(normalizeTimeZone(task.getTimeZone())))
                .toInstant();
    }

    private Optional<Reminder> findTaskReminder(String taskId) {
        return reminderRepository.findByTaskIdAndNotificationType(taskId, NotificationType.TASK_REMINDER);
    }

    private Task attachReminderMinutes(Task task) {
        task.setReminderMinutesBefore(findTaskReminder(task.getTaskId())
                .map(Reminder::getMinutesBefore)
                .orElse(null));
        attachRecurrenceFrequency(task);
        return task;
    }

    private void attachReminderMinutes(List<Task> tasks, String userId) {
        if (tasks.isEmpty()) return;
        Map<String, Integer> reminderMinutes = reminderRepository
                .findAllByTaskIdInAndNotificationType(
                        tasks.stream().map(Task::getTaskId).toList(), NotificationType.TASK_REMINDER)
                .stream()
                .collect(Collectors.toMap(Reminder::getTaskId, Reminder::getMinutesBefore, (first, ignored) -> first));
        tasks.forEach(task -> task.setReminderMinutesBefore(reminderMinutes.get(task.getTaskId())));
        Map<String, TaskRecurrenceFrequency> frequenciesBySeries = new HashMap<>();
        Set<String> seriesIds = tasks.stream()
                .map(Task::getTaskSeriesId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        if (userId != null && !seriesIds.isEmpty()) {
            taskSeriesRepository.findAllBySeriesIdInAndUserId(seriesIds, userId)
                    .forEach(series -> frequenciesBySeries.put(series.getSeriesId(), series.getRecurrenceFrequency()));
        }
        tasks.forEach(task -> task.setRecurrenceFrequency(frequenciesBySeries.get(task.getTaskSeriesId())));
    }

    private void attachRecurrenceFrequency(Task task) {
        if (task.getTaskSeriesId() == null || task.getUserId() == null) return;
        task.setRecurrenceFrequency(taskSeriesRepository
                .findBySeriesIdAndUserId(task.getTaskSeriesId(), task.getUserId())
                .map(TaskSeries::getRecurrenceFrequency)
                .orElse(null));
    }

    private String normalizeTimeZone(String timeZone) {
        String normalized = timeZone == null || timeZone.isBlank() ? "UTC" : timeZone.trim();
        try {
            ZoneId.of(normalized);
        } catch (DateTimeException exception) {
            throw new IllegalArgumentException("Task time zone is invalid.", exception);
        }
        return normalized;
    }

    @Transactional
    public TaskDeletionReceipt deleteTask(String taskId, String userId) {
        return deleteTask(taskId, userId, true);
    }

    @Transactional
    public TaskDeletionReceipt deleteTask(String taskId, String userId, boolean markLinkedStatsNo) {
        Task task = taskRepository.findTaskByTaskIdAndUserId(taskId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Task not found: " + taskId));

        if (task.getTaskSeriesId() != null) {
            return deleteRecurringSeriesCompletely(task.getTaskSeriesId(), userId, markLinkedStatsNo);
        }

        List<Task> subtasks = findTaskDescendants(List.of(taskId), userId);
        List<Task> tasks = new ArrayList<>(subtasks);
        tasks.add(task);
        List<String> taskIds = tasks.stream().map(Task::getTaskId).toList();
        TaskGroupService.TaskGroupDeletionState groups = taskGroupService.snapshotDeletionState(taskIds, userId);
        List<String> reminderIds = reminderIdsForTasks(taskIds, userId);
        List<TaskDeletionReceipt.StatEntryState> statEntriesToRestore = markLinkedStatsNo
                ? statTaskLinkService.synchronizeTaskDeletion(List.of(task), userId)
                : List.of();

        taskGroupService.removeTasksFromGroups(taskIds, userId);
        deleteTaskReminders(taskIds, userId);
        RuntimeDeletionState runtime = deleteTaskRuntimeState(taskIds);
        taskRepository.deleteAll(subtasks);
        taskRepository.delete(task);
        log.info("Task soft-deleted: userId={} taskId={} deletedSubtaskCount={}",
                userId, taskId, subtasks.size());
        return deletionReceipt(tasks, List.of(), groups, reminderIds, runtime, Map.of(), Map.of(), statEntriesToRestore);
    }

    @Transactional
    public TaskDeletionReceipt deleteTaskOccurrence(String taskId, String userId) {
        return deleteTaskOccurrence(taskId, userId, true);
    }

    @Transactional
    public TaskDeletionReceipt deleteTaskOccurrence(String taskId, String userId, boolean markLinkedStatsNo) {
        Task task = taskRepository.findTaskByTaskIdAndUserId(taskId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Task not found: " + taskId));
        if (task.getTaskSeriesId() == null) {
            throw new IllegalArgumentException("Only a recurring task has individual occurrences.");
        }

        List<Task> subtasks = findTaskDescendants(List.of(taskId), userId);
        List<Task> tasks = new ArrayList<>(subtasks);
        tasks.add(task);
        List<String> taskIds = tasks.stream().map(Task::getTaskId).toList();
        TaskGroupService.TaskGroupDeletionState groups = taskGroupService.snapshotDeletionState(taskIds, userId);
        List<String> reminderIds = reminderIdsForTasks(taskIds, userId);
        List<TaskDeletionReceipt.StatEntryState> statEntriesToRestore = markLinkedStatsNo
                ? statTaskLinkService.synchronizeTaskDeletion(List.of(task), userId)
                : List.of();

        taskGroupService.removeTasksFromGroups(taskIds, userId);
        deleteTaskReminders(taskIds, userId);
        RuntimeDeletionState subtaskRuntime = deleteTaskRuntimeState(
                subtasks.stream().map(Task::getTaskId).toList());
        RuntimeDeletionState occurrenceRuntime = clearActiveTaskRuntimeState(List.of(taskId));
        taskRepository.deleteAll(subtasks);
        taskRepository.delete(task);
        log.info("Recurring task occurrence soft-deleted: userId={} taskId={} seriesId={} deletedSubtaskCount={}",
                userId, taskId, task.getTaskSeriesId(), subtasks.size());
        return deletionReceipt(tasks, List.of(), groups, reminderIds,
                subtaskRuntime.merge(occurrenceRuntime), Map.of(), Map.of(), statEntriesToRestore);
    }

    @Transactional
    public TaskDeletionReceipt deleteTaskFutureOccurrences(String taskId, String userId) {
        return deleteTaskFutureOccurrences(taskId, userId, true);
    }

    @Transactional
    public TaskDeletionReceipt deleteTaskFutureOccurrences(String taskId, String userId, boolean markLinkedStatsNo) {
        Task selectedTask = taskRepository.findTaskByTaskIdAndUserId(taskId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Task not found: " + taskId));
        String seriesId = selectedTask.getTaskSeriesId();
        if (seriesId == null || selectedTask.getSeriesOccurrenceAt() == null) {
            throw new IllegalArgumentException("Only a recurring task occurrence can delete future occurrences.");
        }

        var series = taskSeriesRepository.lockBySeriesIdAndUserId(seriesId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Task series not found: " + seriesId));
        LocalDateTime boundary = selectedTask.getSeriesOccurrenceAt();
        List<Task> occurrences = taskRepository
                .findAllByTaskSeriesIdAndUserIdOrderBySeriesOccurrenceAtAsc(seriesId, userId)
                .stream()
                .filter(task -> task.getSeriesOccurrenceAt() != null
                        && task.getSeriesOccurrenceAt().isAfter(boundary))
                .toList();
        List<Task> subtasks = findTaskDescendants(
                occurrences.stream().map(Task::getTaskId).toList(), userId);
        List<Task> tasks = new ArrayList<>(occurrences);
        tasks.addAll(subtasks);
        List<String> taskIds = tasks.stream().map(Task::getTaskId).toList();
        TaskGroupService.TaskGroupDeletionState groups = taskGroupService.snapshotDeletionState(taskIds, userId);
        List<String> reminderIds = reminderIdsForTasks(taskIds, userId);
        TaskDeletionReceipt.TaskSeriesState previousSeriesState = new TaskDeletionReceipt.TaskSeriesState(
                series.getRecurrenceEndDate(), series.isActive());
        List<TaskDeletionReceipt.StatEntryState> statEntriesToRestore = markLinkedStatsNo
                ? statTaskLinkService.synchronizeTaskDeletion(occurrences, userId)
                : List.of();

        taskGroupService.removeTasksFromGroups(taskIds, userId);
        deleteTaskReminders(taskIds, userId);
        RuntimeDeletionState runtime = deleteTaskRuntimeState(taskIds);
        taskRepository.deleteAll(subtasks);
        taskRepository.deleteAll(occurrences);
        series.setRecurrenceEndDate(boundary.toLocalDate());
        series.setActive(false);
        taskSeriesRepository.save(series);

        log.info("Future recurring task occurrences deleted: userId={} taskId={} seriesId={} boundary={} occurrenceCount={}",
                userId, taskId, seriesId, boundary, occurrences.size());
        return deletionReceipt(tasks, List.of(), groups, reminderIds, runtime, Map.of(),
                Map.of(seriesId, previousSeriesState), statEntriesToRestore);
    }

    @Transactional
    public TaskDeletionReceipt deleteRecurringSeriesCompletely(String seriesId, String userId) {
        return deleteRecurringSeriesCompletely(seriesId, userId, true);
    }

    @Transactional
    public TaskDeletionReceipt deleteRecurringSeriesCompletely(String seriesId, String userId, boolean markLinkedStatsNo) {
        var series = taskSeriesRepository.findBySeriesIdAndUserId(seriesId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Task series not found: " + seriesId));
        List<Task> occurrences = taskRepository
                .findAllByTaskSeriesIdAndUserIdOrderBySeriesOccurrenceAtAsc(seriesId, userId);
        List<Task> subtasks = findTaskDescendants(
                occurrences.stream().map(Task::getTaskId).toList(), userId);
        List<Task> tasks = new ArrayList<>(occurrences);
        tasks.addAll(subtasks);
        List<String> taskIds = tasks.stream().map(Task::getTaskId).toList();
        TaskGroupService.TaskGroupDeletionState groups = taskGroupService.snapshotDeletionState(taskIds, userId);
        List<String> reminderIds = reminderIdsForTasks(taskIds, userId);
        Map<String, String> linkedDefinitions = statTaskLinkService
                .getRecurringSeriesLink(seriesId, userId)
                .map(definitionId -> Map.of(seriesId, definitionId))
                .orElseGet(Map::of);
        List<TaskDeletionReceipt.StatEntryState> statEntriesToRestore = markLinkedStatsNo
                ? statTaskLinkService.synchronizeTaskDeletion(occurrences, userId)
                : List.of();

        taskGroupService.removeTasksFromGroups(taskIds, userId);
        deleteTaskReminders(taskIds, userId);
        RuntimeDeletionState runtime = deleteTaskRuntimeState(taskIds);
        statTaskLinkService.clearRecurringSeriesLink(seriesId, userId);
        taskRepository.deleteAll(subtasks);
        taskRepository.deleteAll(occurrences);
        taskSeriesRepository.delete(series);
        log.info("Recurring task series soft-deleted: userId={} seriesId={} occurrenceCount={}",
                userId, seriesId, occurrences.size());
        return deletionReceipt(tasks, List.of(seriesId), groups, reminderIds, runtime,
                linkedDefinitions, Map.of(), statEntriesToRestore);
    }

    @Transactional
    public void restoreTaskDeletion(TaskDeletionReceipt receipt, String userId) {
        restoreSoftDeletedRows("task_series", "series_id", receipt.taskSeriesIds(), userId);
        restoreSoftDeletedRows("task", "task_id", receipt.taskIds(), userId);
        restoreTaskSessions(receipt.taskSessionIds(), userId);
        restoreSoftDeletedRows("scheduled_job", "job_id", receipt.scheduledJobIds(), userId);
        restoreSoftDeletedRows("pomodoro", "pomodoro_id", receipt.pomodoroIds(), userId);
        restoreSoftDeletedRows("reminder", "reminder_id", receipt.reminderIds(), userId);
        restoreSoftDeletedRows("task_group", "group_id", receipt.taskGroupIds(), userId);
        restoreGroupMemberships(receipt.taskGroupMembershipIds(), userId);
        entityManager.clear();

        receipt.taskSeriesStatesToRestore().forEach((seriesId, state) ->
                taskSeriesRepository.findBySeriesIdAndUserId(seriesId, userId).ifPresent(series -> {
                    series.setRecurrenceEndDate(state.recurrenceEndDate());
                    series.setActive(state.active());
                    taskSeriesRepository.save(series);
                }));

        receipt.linkedStatDefinitionsBySeries().forEach((seriesId, definitionId) ->
                statTaskLinkService.restoreRecurringSeriesLink(seriesId, definitionId, userId));
        statTaskLinkService.restoreTaskDeletionEntries(receipt.statEntriesToRestore(), userId);
        if (!receipt.taskIds().isEmpty()) {
            eventPublisher.publishEvent(new TasksRestoredEvent(receipt.taskIds()));
        }
        log.info("Task deletion restored: userId={} taskCount={} seriesCount={}",
                userId, receipt.taskIds().size(), receipt.taskSeriesIds().size());
    }

    private void restoreSoftDeletedRows(String table, String idColumn, List<String> ids, String userId) {
        if (ids.isEmpty()) return;
        jdbcTemplate.update("UPDATE " + table + " SET soft_deleted = false WHERE " + idColumn
                        + " IN (:ids) AND user_id = :userId AND soft_deleted = true",
                new MapSqlParameterSource("ids", ids).addValue("userId", userId));
    }

    private void restoreGroupMemberships(List<String> membershipIds, String userId) {
        if (membershipIds.isEmpty()) return;
        jdbcTemplate.update("""
                        UPDATE task_group_task SET soft_deleted = false
                        WHERE membership_id IN (:ids)
                          AND soft_deleted = true
                          AND group_id IN (SELECT group_id FROM task_group WHERE user_id = :userId AND soft_deleted = false)
                          AND task_id IN (SELECT task_id FROM task WHERE user_id = :userId AND soft_deleted = false)
                        """,
                new MapSqlParameterSource("ids", membershipIds).addValue("userId", userId));
    }

    private void restoreTaskSessions(List<String> sessionIds, String userId) {
        if (sessionIds.isEmpty()) return;
        jdbcTemplate.update("""
                        UPDATE task_session SET soft_deleted = false
                        WHERE session_id IN (:ids)
                          AND soft_deleted = true
                          AND associated_task_id IN (SELECT task_id FROM task WHERE user_id = :userId AND soft_deleted = false)
                        """,
                new MapSqlParameterSource("ids", sessionIds).addValue("userId", userId));
    }

    private TaskDeletionReceipt deletionReceipt(List<Task> tasks, List<String> seriesIds,
                                                TaskGroupService.TaskGroupDeletionState groups,
                                                List<String> reminderIds, RuntimeDeletionState runtime,
                                                Map<String, String> linkedDefinitions) {
        return deletionReceipt(tasks, seriesIds, groups, reminderIds, runtime, linkedDefinitions, Map.of());
    }

    private TaskDeletionReceipt deletionReceipt(List<Task> tasks, List<String> seriesIds,
                                                TaskGroupService.TaskGroupDeletionState groups,
                                                List<String> reminderIds, RuntimeDeletionState runtime,
                                                Map<String, String> linkedDefinitions,
                                                Map<String, TaskDeletionReceipt.TaskSeriesState> seriesStates) {
        return deletionReceipt(tasks, seriesIds, groups, reminderIds, runtime, linkedDefinitions,
                seriesStates, List.of());
    }

    private TaskDeletionReceipt deletionReceipt(List<Task> tasks, List<String> seriesIds,
                                                TaskGroupService.TaskGroupDeletionState groups,
                                                List<String> reminderIds, RuntimeDeletionState runtime,
                                                Map<String, String> linkedDefinitions,
                                                Map<String, TaskDeletionReceipt.TaskSeriesState> seriesStates,
                                                List<TaskDeletionReceipt.StatEntryState> statEntriesToRestore) {
        return new TaskDeletionReceipt(
                tasks.stream().map(Task::getTaskId).distinct().toList(), seriesIds,
                runtime.sessionIds(), runtime.scheduledJobIds(), runtime.pomodoroIds(), reminderIds,
                groups.groupIds(), groups.membershipIds(), linkedDefinitions, seriesStates, statEntriesToRestore);
    }

    private List<String> reminderIdsForTasks(Collection<String> taskIds, String userId) {
        if (taskIds.isEmpty()) return List.of();
        return reminderRepository.findAllByTaskIdInAndUserId(taskIds, userId).stream()
                .map(Reminder::getReminderId).toList();
    }

    private List<Task> findTaskDescendants(Collection<String> rootTaskIds, String userId) {
        ArrayDeque<String> parentIds = new ArrayDeque<>(rootTaskIds);
        Set<String> visitedParents = new HashSet<>();
        Map<String, Task> descendants = new LinkedHashMap<>();
        while (!parentIds.isEmpty()) {
            String parentId = parentIds.removeFirst();
            if (!visitedParents.add(parentId)) continue;
            taskRepository.findAllByUserIdAndParentIdOrderByDisplayOrderAscCreationDateTimeAscTaskIdAsc(
                            userId, parentId)
                    .forEach(task -> {
                        if (descendants.putIfAbsent(task.getTaskId(), task) == null) {
                            parentIds.addLast(task.getTaskId());
                        }
                    });
        }
        return List.copyOf(descendants.values());
    }

    /**
     * Deletes every task scheduled after today, including completed and skipped tasks.
     * Recurring series are deactivated so their deleted future occurrences cannot return.
     */
    @Transactional
    public int deleteAllFutureTasks(String userId) {
        LocalDateTime futureBoundary = LocalDate.now().plusDays(1).atStartOfDay();
        List<Task> scheduledFutureTasks = taskRepository
                .findAllByUserIdAndScheduledPerformDateTimeGreaterThanEqualOrderByScheduledPerformDateTimeAsc(
                        userId, futureBoundary);
        if (scheduledFutureTasks.isEmpty()) {
            return 0;
        }

        Map<String, Task> tasksToDelete = new LinkedHashMap<>();
        ArrayDeque<String> taskIdsToExpand = new ArrayDeque<>();
        scheduledFutureTasks.forEach(task -> {
            tasksToDelete.put(task.getTaskId(), task);
            taskIdsToExpand.add(task.getTaskId());
        });

        while (!taskIdsToExpand.isEmpty()) {
            String parentId = taskIdsToExpand.removeFirst();
            taskRepository.findAllByUserIdAndParentIdOrderByDisplayOrderAsc(userId, parentId)
                    .forEach(subtask -> {
                        if (tasksToDelete.putIfAbsent(subtask.getTaskId(), subtask) == null) {
                            taskIdsToExpand.addLast(subtask.getTaskId());
                        }
                    });
        }

        taskGroupService.removeTasksFromGroups(tasksToDelete.keySet(), userId);
        deleteTaskReminders(tasksToDelete.keySet(), userId);
        deleteTaskRuntimeState(tasksToDelete.keySet());

        tasksToDelete.values().stream()
                .map(Task::getTaskSeriesId)
                .filter(Objects::nonNull)
                .distinct()
                .forEach(seriesId -> taskSeriesRepository.findBySeriesIdAndUserId(seriesId, userId)
                        .ifPresent(series -> {
                            series.setActive(false);
                            taskSeriesRepository.save(series);
                        }));

        List<Task> deletionOrder = new ArrayList<>(tasksToDelete.values());
        Collections.reverse(deletionOrder);
        taskRepository.deleteAll(deletionOrder);

        log.info("Future tasks deleted: userId={} futureBoundary={} taskCount={}",
                userId, futureBoundary, deletionOrder.size());
        return deletionOrder.size();
    }

    private void deleteTaskReminders(Collection<String> taskIds, String userId) {
        if (taskIds.isEmpty()) return;
        reminderRepository.softDeleteByTaskIdInAndUserId(taskIds, userId);
        reminderRepository.flush();
    }

    private RuntimeDeletionState deleteTaskRuntimeState(Collection<String> taskIds) {
        List<String> distinctTaskIds = taskIds.stream()
                .filter(Objects::nonNull)
                .distinct()
                .toList();
        if (distinctTaskIds.isEmpty()) return RuntimeDeletionState.empty();

        List<TaskSession> taskSessions = taskSessionRepository.findAllByAssociatedTaskIdIn(distinctTaskIds);
        taskSessionRepository.deleteAll(taskSessions);
        taskSessionRepository.flush();

        List<ScheduledJob> scheduledJobs = scheduledJobRepository.findAllByAssociatedTaskIdIn(distinctTaskIds);
        scheduledJobRepository.deleteAll(scheduledJobs);
        scheduledJobRepository.flush();

        List<Pomodoro> pomodoros = pomodoroRepository.findAllByAssociatedTaskIdIn(distinctTaskIds);
        pomodoroRepository.deleteAll(pomodoros);
        pomodoroRepository.flush();

        eventPublisher.publishEvent(new TasksDeletedEvent(distinctTaskIds));
        log.info("Task runtime state deleted: taskCount={} sessionCount={} scheduledJobCount={} pomodoroCount={}",
                distinctTaskIds.size(), taskSessions.size(), scheduledJobs.size(), pomodoros.size());
        return runtimeDeletionState(taskSessions, scheduledJobs, pomodoros);
    }

    private RuntimeDeletionState clearActiveTaskRuntimeState(Collection<String> taskIds) {
        List<String> distinctTaskIds = taskIds.stream()
                .filter(Objects::nonNull)
                .distinct()
                .toList();
        if (distinctTaskIds.isEmpty()) return RuntimeDeletionState.empty();

        List<TaskSession> activeTaskSessions = taskSessionRepository
                .findAllByAssociatedTaskIdInAndActiveIsTrue(distinctTaskIds);
        taskSessionRepository.deleteAll(activeTaskSessions);
        taskSessionRepository.flush();

        List<ScheduledJob> scheduledJobs = scheduledJobRepository.findAllByAssociatedTaskIdIn(distinctTaskIds);
        scheduledJobRepository.deleteAll(scheduledJobs);
        scheduledJobRepository.flush();

        List<Pomodoro> activePomodoros = pomodoroRepository
                .findAllByAssociatedTaskIdInAndIsActiveIsTrue(distinctTaskIds);
        pomodoroRepository.deleteAll(activePomodoros);
        pomodoroRepository.flush();

        eventPublisher.publishEvent(new TasksDeletedEvent(distinctTaskIds));
        log.info("Active task runtime state cleared: taskCount={} sessionCount={} scheduledJobCount={} pomodoroCount={}",
                distinctTaskIds.size(), activeTaskSessions.size(), scheduledJobs.size(), activePomodoros.size());
        return runtimeDeletionState(activeTaskSessions, scheduledJobs, activePomodoros);
    }

    private RuntimeDeletionState runtimeDeletionState(List<TaskSession> sessions,
                                                     List<ScheduledJob> scheduledJobs,
                                                     List<Pomodoro> pomodoros) {
        return new RuntimeDeletionState(
                sessions.stream().map(TaskSession::getSessionId).toList(),
                scheduledJobs.stream().map(ScheduledJob::getJobId).toList(),
                pomodoros.stream().map(Pomodoro::getPomodoroId).toList());
    }

    private record RuntimeDeletionState(List<String> sessionIds, List<String> scheduledJobIds,
                                        List<String> pomodoroIds) {
        private RuntimeDeletionState {
            sessionIds = List.copyOf(sessionIds);
            scheduledJobIds = List.copyOf(scheduledJobIds);
            pomodoroIds = List.copyOf(pomodoroIds);
        }

        private static RuntimeDeletionState empty() {
            return new RuntimeDeletionState(List.of(), List.of(), List.of());
        }

        private RuntimeDeletionState merge(RuntimeDeletionState other) {
            return new RuntimeDeletionState(
                    java.util.stream.Stream.concat(sessionIds.stream(), other.sessionIds.stream()).distinct().toList(),
                    java.util.stream.Stream.concat(scheduledJobIds.stream(), other.scheduledJobIds.stream()).distinct().toList(),
                    java.util.stream.Stream.concat(pomodoroIds.stream(), other.pomodoroIds.stream()).distinct().toList());
        }
    }

    // Convenience methods for common queries
    public List<Task> getAllMainTasks(String userId) {
        return findTasks(TaskQuery.builder().userId(userId).build());
    }

    public List<Task> getTodayTasks(String userId) {
        return findTasks(TaskQuery.builder().period(TaskQuery.DatePeriod.TODAY).userId(userId).build());
    }

    public List<Task> getUndatedTasks(String userId) {
        return findTasks(TaskQuery.builder().scheduled(false).userId(userId).build());
    }

    public List<Task> getIncompleteTasks(String userId) {
        return findTasks(TaskQuery.builder().completed(false).userId(userId).build());
    }

    public Optional<Task> getHighestPriorityIncompleteTask(String userId) {
        TaskQuery query = TaskQuery.builder()
                .completed(false)
                .userId(userId)
                .build();

        Sort prioritySort = Sort.by(
                Sort.Order.asc("completed"),
                Sort.Order.desc("importance"),
                Sort.Order.desc("creationDateTime"),
                Sort.Order.asc("taskId")
        );
        return taskRepository.findAll(TaskSpecifications.matchesQuery(query), prioritySort)
                .stream()
                .map(this::attachReminderMinutes)
                .findFirst();
    }

    @Transactional
    public List<Task> reorderMainTasks(List<String> taskIds, String userId) {
        if (taskIds == null || taskIds.stream().anyMatch(Objects::isNull)
                || taskIds.size() != taskIds.stream().distinct().count()) {
            throw new IllegalArgumentException("The task reorder list must contain unique task IDs.");
        }

        List<TaskRepository.MainTaskOrder> currentOrder = taskRepository.findMainTaskOrder(userId);
        Set<String> requestedIds = new HashSet<>(taskIds);
        Set<String> visibleIds = currentOrder.stream()
                .map(TaskRepository.MainTaskOrder::getTaskId)
                .collect(Collectors.toSet());
        if (!visibleIds.containsAll(requestedIds)) {
            throw new IllegalArgumentException("The reorder list contains a task that does not belong to the user.");
        }

        List<Integer> selectedPositions = new ArrayList<>();
        List<String> reorderedIds = currentOrder.stream()
                .map(TaskRepository.MainTaskOrder::getTaskId)
                .collect(Collectors.toCollection(ArrayList::new));
        for (int index = 0; index < reorderedIds.size(); index++) {
            if (requestedIds.contains(reorderedIds.get(index))) {
                selectedPositions.add(index);
            }
        }
        for (int index = 0; index < selectedPositions.size(); index++) {
            reorderedIds.set(selectedPositions.get(index), taskIds.get(index));
        }

        Map<String, Integer> originalPositions = currentOrder.stream()
                .collect(Collectors.toMap(TaskRepository.MainTaskOrder::getTaskId,
                        TaskRepository.MainTaskOrder::getDisplayOrder));
        // Deleted or skipped tasks can leave gaps. Preserve those slots; only duplicate
        // positions need normalization to keep the requested order deterministic.
        boolean duplicatePositions = new HashSet<>(originalPositions.values()).size() != currentOrder.size();
        Map<String, Integer> changedPositions = new HashMap<>();
        for (int index = 0; index < reorderedIds.size(); index++) {
            String taskId = reorderedIds.get(index);
            int position = duplicatePositions ? index : currentOrder.get(index).getDisplayOrder();
            if (originalPositions.get(taskId) != position) {
                changedPositions.put(taskId, position);
            }
        }

        if (changedPositions.isEmpty()) return List.of();

        Map<String, Task> tasksById = taskRepository.findAllByTaskIdInAndUserId(changedPositions.keySet(), userId)
                .stream()
                .collect(Collectors.toMap(Task::getTaskId, task -> task));
        changedPositions.forEach((taskId, position) -> tasksById.get(taskId).setDisplayOrder(position));

        List<Task> changedTasks = reorderedIds.stream()
                .filter(changedPositions::containsKey)
                .map(tasksById::get)
                .toList();
        attachReminderMinutes(changedTasks, userId);
        log.info("Tasks reordered: userId={} selectedCount={} changedCount={}",
                userId, taskIds.size(), changedPositions.size());
        return changedTasks;
    }

    public void prependSeriesOccurrences(List<Task> newOccurrences, String userId) {
        if (newOccurrences.isEmpty()) return;

        Set<String> newOccurrenceIds = newOccurrences.stream()
                .map(Task::getTaskId)
                .collect(Collectors.toSet());
        List<Task> mainTasks = taskRepository.findAllByUserIdAndParentIdIsNullOrderByDisplayOrderAsc(userId);
        mainTasks.stream()
                .filter(task -> !newOccurrenceIds.contains(task.getTaskId()))
                .forEach(task -> task.setDisplayOrder(task.getDisplayOrder() + newOccurrences.size()));
        for (int index = 0; index < newOccurrences.size(); index++) {
            newOccurrences.get(index).setDisplayOrder(newOccurrences.size() - index - 1);
        }
        taskRepository.saveAll(mainTasks);
    }

    private void prependTaskOrder(String userId, String parentId) {
        List<Task> siblingTasks = parentId == null
                ? taskRepository.findAllByUserIdAndParentIdIsNullOrderByDisplayOrderAsc(userId)
                : taskRepository.findAllByUserIdAndParentIdOrderByDisplayOrderAsc(userId, parentId);
        siblingTasks.forEach(task -> task.setDisplayOrder(task.getDisplayOrder() + 1));
        if (!siblingTasks.isEmpty()) {
            taskRepository.saveAll(siblingTasks);
        }
    }

    private int nextDisplayOrder(String userId, String parentId) {
        Optional<Task> lastTask = parentId == null
                ? taskRepository.findTopByUserIdAndParentIdIsNullOrderByDisplayOrderDesc(userId)
                : taskRepository.findTopByUserIdAndParentIdOrderByDisplayOrderDesc(userId, parentId);
        return lastTask.map(task -> task.getDisplayOrder() + 1).orElse(0);
    }

    private String normalizeOptionalId(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private LocalDate taskDate(Task task) {
        if (task.getScheduledPerformDateTime() != null) {
            return task.getScheduledPerformDateTime().toLocalDate();
        }
        return task.getSeriesOccurrenceAt() == null ? null : task.getSeriesOccurrenceAt().toLocalDate();
    }

}
