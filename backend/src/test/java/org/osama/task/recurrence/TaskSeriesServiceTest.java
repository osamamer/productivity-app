package org.osama.task.recurrence;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.osama.requests.NewTaskRequest;
import org.osama.task.Task;
import org.osama.task.TaskRepository;
import org.osama.task.TaskSkipReason;
import org.osama.task.TaskService;
import org.osama.task.TaskQuery;
import org.osama.requests.UpdateTaskRequest;
import org.osama.user.User;
import org.osama.user.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class TaskSeriesServiceTest {
    private static final String USER_ID = "recurring-task-user";

    @Autowired private TaskSeriesService taskSeriesService;
    @Autowired private TaskSeriesRepository seriesRepository;
    @Autowired private TaskRepository taskRepository;
    @Autowired private TaskService taskService;
    @Autowired private UserRepository userRepository;

    @BeforeEach
    void setUp() {
        userRepository.save(User.builder()
                .id(USER_ID)
                .email("recurring@test.com")
                .firstName("Recurring")
                .lastName("Task")
                .username("recurring-task")
                .active(true)
                .build());
    }

    @Test
    void createsConcreteOccurrencesAndExpansionIsIdempotent() {
        LocalDateTime start = LocalDateTime.now().plusDays(1).withSecond(0).withNano(0);
        NewTaskRequest request = request(start);
        request.setRecurrenceFrequency(TaskRecurrenceFrequency.DAILY);
        request.setRecurrenceEndDate(start.toLocalDate().plusDays(2));

        Task first = taskSeriesService.createSeries(request, USER_ID);
        List<Task> occurrences = taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(first.getTaskSeriesId());

        assertEquals(3, occurrences.size());
        assertEquals(first.getTaskId(), occurrences.get(0).getTaskId());
        assertNotNull(seriesRepository.findBySeriesIdAndUserId(first.getTaskSeriesId(), USER_ID).orElse(null));

        taskSeriesService.expandActiveSeries();

        assertEquals(3, taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(first.getTaskSeriesId()).size());
    }

    @Test
    void taskQueriesIncludeTheirSeriesFrequency() {
        LocalDateTime start = LocalDateTime.now().plusDays(1).withSecond(0).withNano(0);
        NewTaskRequest request = request(start);
        request.setRecurrenceFrequency(TaskRecurrenceFrequency.DAILY);
        request.setRecurrenceEndDate(start.toLocalDate().plusDays(1));
        Task first = taskSeriesService.createSeries(request, USER_ID);

        Task queried = taskService.findTasks(TaskQuery.builder().userId(USER_ID).build()).stream()
                .filter(task -> task.getTaskId().equals(first.getTaskId()))
                .findFirst()
                .orElseThrow();

        assertEquals(first.getTaskSeriesId(), queried.getTaskSeriesId());
        assertEquals(1, seriesRepository.findAllBySeriesIdInAndUserId(List.of(first.getTaskSeriesId()), USER_ID).size());
        assertEquals(TaskRecurrenceFrequency.DAILY, queried.getRecurrenceFrequency());
    }

    @Test
    void movingOneOccurrenceDoesNotChangeTheSeriesOrOtherOccurrences() {
        LocalDateTime start = LocalDateTime.now().plusDays(1).withSecond(0).withNano(0);
        NewTaskRequest request = request(start);
        request.setRecurrenceFrequency(TaskRecurrenceFrequency.DAILY);
        request.setRecurrenceEndDate(start.toLocalDate().plusDays(2));

        Task first = taskSeriesService.createSeries(request, USER_ID);
        List<Task> originalOccurrences = taskRepository
                .findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(first.getTaskSeriesId());
        Task second = originalOccurrences.get(1);
        LocalDateTime movedDateTime = second.getScheduledPerformDateTime().plusDays(3);

        UpdateTaskRequest update = new UpdateTaskRequest();
        update.setScheduledPerformDateTime(movedDateTime.toString());
        taskService.updateTask(second.getTaskId(), update, USER_ID);

        List<Task> updatedOccurrences = taskRepository
                .findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(first.getTaskSeriesId());
        assertEquals(start, updatedOccurrences.get(0).getScheduledPerformDateTime());
        assertEquals(movedDateTime, updatedOccurrences.get(1).getScheduledPerformDateTime());
        assertEquals(start.plusDays(2), updatedOccurrences.get(2).getScheduledPerformDateTime());
        assertEquals(start, seriesRepository.findBySeriesIdAndUserId(first.getTaskSeriesId(), USER_ID)
                .orElseThrow().getStartDateTime());
        assertEquals(originalOccurrences.get(1).getSeriesOccurrenceAt(),
                updatedOccurrences.get(1).getSeriesOccurrenceAt());
    }

    @Test
    void changingSeriesStartTimeReschedulesUpcomingOccurrencesTogether() {
        LocalDateTime start = LocalDateTime.now().plusDays(1).withSecond(0).withNano(0);
        NewTaskRequest request = request(start);
        request.setRecurrenceFrequency(TaskRecurrenceFrequency.DAILY);
        request.setRecurrenceEndDate(start.toLocalDate().plusDays(2));

        Task first = taskSeriesService.createSeries(request, USER_ID);
        List<Task> originalOccurrences = taskRepository
                .findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(first.getTaskSeriesId());
        int nextHour = start.getHour() == 23 ? 22 : start.getHour() + 1;
        LocalDateTime newStart = start.withHour(nextHour);
        TaskSeriesUpdateRequest update = new TaskSeriesUpdateRequest();
        update.setStartDateTime(newStart);
        update.setRecurrenceFrequency(TaskRecurrenceFrequency.DAILY);
        update.setRecurrenceEndDate(start.toLocalDate().plusDays(2));
        update.setTimeZone("UTC");

        taskSeriesService.updateSeries(first.getTaskSeriesId(), update, USER_ID);

        List<Task> occurrences = taskRepository
                .findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(first.getTaskSeriesId());
        assertEquals(3, occurrences.size());
        assertEquals(originalOccurrences.stream().map(Task::getTaskId).toList(),
                occurrences.stream().map(Task::getTaskId).toList());
        assertTrue(occurrences.stream().allMatch(task -> !task.isSkipped()));
        assertTrue(occurrences.stream().allMatch(task ->
                task.getScheduledPerformDateTime().getHour() == newStart.getHour()));
        assertTrue(occurrences.stream().anyMatch(task ->
                task.getScheduledPerformDateTime().equals(newStart)));
        assertEquals(newStart, seriesRepository.findBySeriesIdAndUserId(first.getTaskSeriesId(), USER_ID)
                .orElseThrow().getStartDateTime());
    }

    @Test
    void changingSeriesTimeKeepsHistoricalAndCompletedOccurrencesWithoutCreatingCopies() {
        LocalDate today = LocalDate.now(java.time.ZoneOffset.UTC);
        LocalDateTime start = today.minusDays(3).atTime(9, 0);
        NewTaskRequest request = request(start);
        request.setRecurrenceFrequency(TaskRecurrenceFrequency.DAILY);
        request.setRecurrenceEndDate(today.plusDays(2));
        Task first = taskSeriesService.createSeries(request, USER_ID);
        List<Task> original = taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(first.getTaskSeriesId());
        original.forEach(task -> {
            if (!task.getSeriesOccurrenceAt().toLocalDate().equals(today.plusDays(2))
                    && !task.getSeriesOccurrenceAt().toLocalDate().equals(today.minusDays(1))) {
                UpdateTaskRequest completion = new UpdateTaskRequest();
                completion.setCompleted(true);
                taskService.updateTask(task.getTaskId(), completion, USER_ID);
            }
        });

        for (int hour : List.of(13, 15, 9)) {
            TaskSeriesUpdateRequest update = new TaskSeriesUpdateRequest();
            update.setStartDateTime(start.withHour(hour));
            update.setRecurrenceFrequency(TaskRecurrenceFrequency.DAILY);
            update.setRecurrenceEndDate(today.plusDays(2));
            update.setTimeZone("UTC");
            taskSeriesService.updateSeries(first.getTaskSeriesId(), update, USER_ID);
            taskSeriesService.expandActiveSeries();

            List<Task> occurrences = taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(first.getTaskSeriesId());
            assertEquals(original.stream().map(Task::getTaskId).toList(), occurrences.stream().map(Task::getTaskId).toList());
            assertEquals(4, occurrences.stream().filter(Task::isCompleted).count());
            assertEquals(9, occurrences.get(2).getScheduledPerformDateTime().getHour());
            assertTrue(occurrences.stream().filter(Task::isCompleted)
                    .allMatch(task -> task.getScheduledPerformDateTime().getHour() == 9));
            assertEquals(hour, occurrences.get(5).getScheduledPerformDateTime().getHour());
        }
    }

    @Test
    void changingOnlyTheSeriesTimeUpdatesTodayAndKeepsDeletedDatesDeleted() {
        LocalDate today = LocalDate.now();
        LocalDateTime start = today.atTime(12, 0);
        NewTaskRequest request = request(start);
        request.setRecurrenceFrequency(TaskRecurrenceFrequency.DAILY);
        request.setRecurrenceEndDate(today.plusDays(2));

        Task first = taskSeriesService.createSeries(request, USER_ID);
        List<Task> originalOccurrences = taskRepository
                .findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(first.getTaskSeriesId());
        Task deletedOccurrence = originalOccurrences.get(1);
        taskService.deleteTaskOccurrence(deletedOccurrence.getTaskId(), USER_ID);

        LocalDateTime newStart = start.withHour(13);
        TaskSeriesUpdateRequest update = new TaskSeriesUpdateRequest();
        update.setStartDateTime(newStart);
        update.setRecurrenceFrequency(TaskRecurrenceFrequency.DAILY);
        update.setRecurrenceEndDate(today.plusDays(2));
        update.setTimeZone("UTC");
        taskSeriesService.updateSeries(first.getTaskSeriesId(), update, USER_ID);

        List<Task> occurrences = taskRepository
                .findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(first.getTaskSeriesId());
        assertEquals(2, occurrences.size());
        assertTrue(occurrences.stream().allMatch(task -> task.getScheduledPerformDateTime().getHour() == 13));
        assertTrue(occurrences.stream().anyMatch(task -> task.getTaskId().equals(originalOccurrences.get(0).getTaskId())));
        assertTrue(occurrences.stream().anyMatch(task -> task.getTaskId().equals(originalOccurrences.get(2).getTaskId())));
        assertTrue(taskRepository.findTaskByTaskId(deletedOccurrence.getTaskId()).isEmpty());
        assertTrue(taskRepository.existsAnyByTaskSeriesIdAndSeriesOccurrenceAt(
                first.getTaskSeriesId(), deletedOccurrence.getSeriesOccurrenceAt()));
    }

    @Test
    void seriesExpansionPrependsOccurrencesWithoutChangingTheirEstablishedOrder() {
        Task existingTask = taskService.createTask(
                request(LocalDateTime.now().plusHours(1).withSecond(0).withNano(0)), USER_ID);
        LocalDateTime start = LocalDateTime.now().plusDays(1).withSecond(0).withNano(0);
        NewTaskRequest request = request(start);
        request.setRecurrenceFrequency(TaskRecurrenceFrequency.DAILY);
        request.setRecurrenceEndDate(start.toLocalDate().plusDays(2));

        Task first = taskSeriesService.createSeries(request, USER_ID);
        List<Task> occurrences = taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(
                first.getTaskSeriesId());

        assertEquals(3, taskRepository.findTaskByTaskId(existingTask.getTaskId()).orElseThrow().getDisplayOrder());
        assertEquals(List.of(2, 1, 0), occurrences.stream().map(Task::getDisplayOrder).toList());
    }

    @Test
    void completingAnOccurrenceDoesNotCompleteTheSeries() {
        LocalDateTime start = LocalDateTime.now().plusDays(1).withSecond(0).withNano(0);
        NewTaskRequest request = request(start);
        request.setRecurrenceFrequency(TaskRecurrenceFrequency.DAILY);
        request.setRecurrenceEndDate(start.toLocalDate().plusDays(1));

        Task first = taskSeriesService.createSeries(request, USER_ID);
        UpdateTaskRequest update = new UpdateTaskRequest();
        update.setCompleted(true);
        taskService.updateTask(first.getTaskId(), update, USER_ID);

        taskSeriesService.expandActiveSeries();

        assertTrue(taskRepository.findTaskByTaskId(first.getTaskId()).orElseThrow().isCompleted());
        assertEquals(2, taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(first.getTaskSeriesId()).size());
        assertTrue(seriesRepository.findBySeriesIdAndUserId(first.getTaskSeriesId(), USER_ID).orElseThrow().isActive());
    }

    @Test
    void deletingARecurringTaskPermanentlyDeletesTheWholeSeries() {
        LocalDateTime start = LocalDateTime.now().plusDays(1).withSecond(0).withNano(0);
        NewTaskRequest request = request(start);
        request.setRecurrenceFrequency(TaskRecurrenceFrequency.DAILY);
        request.setRecurrenceEndDate(start.toLocalDate().plusDays(2));

        Task first = taskSeriesService.createSeries(request, USER_ID);
        Task second = taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(first.getTaskSeriesId()).get(1);
        List<String> occurrenceIds = taskRepository
                .findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(first.getTaskSeriesId())
                .stream()
                .map(Task::getTaskId)
                .toList();

        taskService.deleteTask(second.getTaskId(), USER_ID);
        taskSeriesService.expandActiveSeries();

        assertTrue(occurrenceIds.stream().noneMatch(taskId -> taskRepository.findTaskByTaskId(taskId).isPresent()));
        assertTrue(taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(first.getTaskSeriesId()).isEmpty());
        assertTrue(seriesRepository.findBySeriesIdAndUserId(first.getTaskSeriesId(), USER_ID).isEmpty());
        assertEquals(0, taskService.getAllMainTasks(USER_ID).stream()
                .filter(task -> first.getTaskSeriesId().equals(task.getTaskSeriesId())).count());
    }

    @Test
    void deletingOneOccurrenceKeepsTheSeriesAndOtherOccurrences() {
        LocalDateTime start = LocalDateTime.now().plusDays(1).withSecond(0).withNano(0);
        NewTaskRequest request = request(start);
        request.setRecurrenceFrequency(TaskRecurrenceFrequency.DAILY);
        request.setRecurrenceEndDate(start.toLocalDate().plusDays(2));

        Task first = taskSeriesService.createSeries(request, USER_ID);
        Task second = taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(first.getTaskSeriesId()).get(1);

        taskService.deleteTaskOccurrence(second.getTaskId(), USER_ID);
        taskSeriesService.expandActiveSeries();

        List<Task> occurrences = taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(first.getTaskSeriesId());
        assertEquals(2, occurrences.size());
        assertTrue(taskRepository.findTaskByTaskId(second.getTaskId()).isEmpty());
        assertTrue(taskRepository.existsAnyByTaskSeriesIdAndSeriesOccurrenceAt(
                first.getTaskSeriesId(), second.getSeriesOccurrenceAt()));
        assertTrue(seriesRepository.findBySeriesIdAndUserId(first.getTaskSeriesId(), USER_ID).orElseThrow().isActive());
        assertEquals(2, taskService.getAllMainTasks(USER_ID).stream()
                .filter(task -> first.getTaskSeriesId().equals(task.getTaskSeriesId())).count());
    }

    @Test
    void stoppingASeriesKeepsTheAnchorAndHidesFutureOccurrences() {
        LocalDateTime start = LocalDateTime.now().plusDays(1).withSecond(0).withNano(0);
        NewTaskRequest request = request(start);
        request.setRecurrenceFrequency(TaskRecurrenceFrequency.DAILY);
        request.setRecurrenceEndDate(start.toLocalDate().plusDays(2));

        Task first = taskSeriesService.createSeries(request, USER_ID);
        taskSeriesService.stopSeries(first.getTaskSeriesId(), USER_ID);

        TaskSeries series = seriesRepository.findBySeriesIdAndUserId(first.getTaskSeriesId(), USER_ID).orElseThrow();
        assertFalse(series.isActive());
        List<Task> occurrences = taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(first.getTaskSeriesId());
        assertFalse(occurrences.get(0).isSkipped());
        assertTrue(occurrences.stream().skip(1).allMatch(Task::isSkipped));
        taskSeriesService.expandActiveSeries();
        assertTrue(taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(first.getTaskSeriesId()).stream()
                .skip(1)
                .allMatch(Task::isSkipped));
        assertEquals(1, taskService.getAllMainTasks(USER_ID).stream()
                .filter(task -> first.getTaskSeriesId().equals(task.getTaskSeriesId()))
                .count());
    }

    @Test
    void updatingASeriesRestoresRetiredOccurrencesButNotExplicitlySkippedOnes() {
        LocalDateTime start = LocalDateTime.now().plusDays(1).withSecond(0).withNano(0);
        NewTaskRequest request = request(start);
        request.setRecurrenceFrequency(TaskRecurrenceFrequency.DAILY);
        request.setRecurrenceEndDate(start.toLocalDate().plusDays(2));

        Task first = taskSeriesService.createSeries(request, USER_ID);
        Task second = taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(first.getTaskSeriesId()).get(1);
        second.setSkipped(true);
        second.setSkipReason(TaskSkipReason.USER);
        taskRepository.save(second);

        TaskSeriesUpdateRequest update = new TaskSeriesUpdateRequest();
        update.setRecurrenceFrequency(TaskRecurrenceFrequency.DAILY);
        update.setRecurrenceEndDate(start.toLocalDate().plusDays(4));
        update.setTimeZone("UTC");
        taskSeriesService.updateSeries(first.getTaskSeriesId(), update, USER_ID);

        List<Task> occurrences = taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(first.getTaskSeriesId());
        assertEquals(5, occurrences.size());
        assertTrue(second.isSkipped());
        assertEquals(4, taskService.getAllMainTasks(USER_ID).stream()
                .filter(task -> first.getTaskSeriesId().equals(task.getTaskSeriesId())).count());
    }

    @Test
    void settingTheSeriesReminderChangesEveryUpcomingOccurrenceAndLaterOnes() {
        LocalDateTime start = LocalDateTime.now().plusDays(1).withSecond(0).withNano(0);
        NewTaskRequest request = request(start);
        request.setRecurrenceFrequency(TaskRecurrenceFrequency.DAILY);
        request.setRecurrenceEndDate(start.toLocalDate().plusDays(2));
        Task first = taskSeriesService.createSeries(request, USER_ID);

        TaskSeriesResponse updated = taskSeriesService.updateReminder(first.getTaskSeriesId(), 15, USER_ID);

        assertEquals(15, updated.reminderMinutesBefore());
        assertTrue(taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(first.getTaskSeriesId())
                .stream()
                .map(task -> taskService.getTaskForUserOrThrow(task.getTaskId(), USER_ID).getReminderMinutesBefore())
                .allMatch(minutes -> Integer.valueOf(15).equals(minutes)));
    }

    @Test
    void settingTheSeriesReminderIncludesTodaysOccurrenceAfterItsTimeHasPassed() {
        LocalDateTime midnight = LocalDate.now(ZoneOffset.UTC).atStartOfDay();
        NewTaskRequest request = request(midnight);
        request.setRecurrenceFrequency(TaskRecurrenceFrequency.DAILY);
        request.setRecurrenceEndDate(midnight.toLocalDate().plusDays(1));
        Task today = taskSeriesService.createSeries(request, USER_ID);

        taskSeriesService.updateReminder(today.getTaskSeriesId(), 15, USER_ID);

        assertEquals(15, taskService.getTaskForUserOrThrow(today.getTaskId(), USER_ID).getReminderMinutesBefore());
    }

    @Test
    void updatingSeriesPriorityChangesEveryMaterializedOccurrence() {
        LocalDateTime start = LocalDateTime.now().plusDays(1).withSecond(0).withNano(0);
        NewTaskRequest request = request(start);
        request.setImportance(3);
        request.setRecurrenceFrequency(TaskRecurrenceFrequency.DAILY);
        request.setRecurrenceEndDate(start.toLocalDate().plusDays(2));

        Task first = taskSeriesService.createSeries(request, USER_ID);
        TaskSeriesUpdateRequest update = new TaskSeriesUpdateRequest();
        update.setRecurrenceFrequency(TaskRecurrenceFrequency.DAILY);
        update.setRecurrenceEndDate(start.toLocalDate().plusDays(2));
        update.setTimeZone("UTC");
        update.setImportance(9);

        TaskSeriesResponse updated = taskSeriesService.updateSeries(first.getTaskSeriesId(), update, USER_ID);

        assertEquals(9, updated.importance());
        assertTrue(taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(first.getTaskSeriesId())
                .stream().allMatch(task -> task.getImportance() == 9));
    }

    @Test
    void repeatSubtasksCopiesTheAnchorChecklistToEachOccurrenceOnlyOnce() {
        LocalDateTime start = LocalDateTime.now().plusDays(1).withSecond(0).withNano(0);
        Task first = taskService.createTask(request(start), USER_ID);
        NewTaskRequest subtaskRequest = new NewTaskRequest();
        subtaskRequest.setName("Prepare notes");
        subtaskRequest.setParentId(first.getTaskId());
        taskService.createTask(subtaskRequest, USER_ID);

        TaskSeriesRuleRequest rule = new TaskSeriesRuleRequest();
        rule.setRecurrenceFrequency(TaskRecurrenceFrequency.DAILY);
        rule.setRecurrenceEndDate(start.toLocalDate().plusDays(2));
        rule.setTimeZone("UTC");
        rule.setRepeatSubtasks(true);
        TaskSeriesResponse series = taskSeriesService.createSeriesFromTask(first.getTaskId(), rule, USER_ID);

        List<Task> occurrences = taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(series.seriesId());
        assertTrue(series.repeatSubtasks());
        assertEquals(3, occurrences.size());
        occurrences.forEach(occurrence -> assertEquals(List.of("Prepare notes"),
                taskService.getSubtasks(occurrence.getTaskId(), USER_ID).stream().map(Task::getName).toList()));

        taskSeriesService.expandActiveSeries();
        occurrences.forEach(occurrence -> assertEquals(1,
                taskService.getSubtasks(occurrence.getTaskId(), USER_ID).size()));
    }

    @Test
    void enablingRepeatSubtasksFillsAlreadyMaterializedOccurrences() {
        LocalDateTime start = LocalDateTime.now().plusDays(1).withSecond(0).withNano(0);
        Task first = taskService.createTask(request(start), USER_ID);
        NewTaskRequest subtaskRequest = new NewTaskRequest();
        subtaskRequest.setName("Prepare notes");
        subtaskRequest.setParentId(first.getTaskId());
        taskService.createTask(subtaskRequest, USER_ID);

        TaskSeriesRuleRequest rule = new TaskSeriesRuleRequest();
        rule.setRecurrenceFrequency(TaskRecurrenceFrequency.DAILY);
        rule.setRecurrenceEndDate(start.toLocalDate().plusDays(2));
        rule.setTimeZone("UTC");
        TaskSeriesResponse series = taskSeriesService.createSeriesFromTask(first.getTaskId(), rule, USER_ID);
        Task second = taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(series.seriesId()).get(1);
        assertTrue(taskService.getSubtasks(second.getTaskId(), USER_ID).isEmpty());

        TaskSeriesUpdateRequest update = new TaskSeriesUpdateRequest();
        update.setRecurrenceFrequency(TaskRecurrenceFrequency.DAILY);
        update.setRecurrenceEndDate(start.toLocalDate().plusDays(2));
        update.setTimeZone("UTC");
        update.setRepeatSubtasks(true);
        taskSeriesService.updateSeries(series.seriesId(), update, USER_ID);

        assertEquals(List.of("Prepare notes"), taskService.getSubtasks(second.getTaskId(), USER_ID)
                .stream().map(Task::getName).toList());
    }

    private NewTaskRequest request(LocalDateTime start) {
        NewTaskRequest request = new NewTaskRequest();
        request.setName("Review recurring work");
        request.setScheduledPerformDateTime(start.toString());
        request.setTimeZone("UTC");
        return request;
    }
}
