package org.osama.stat;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.parallel.Execution;
import org.junit.jupiter.api.parallel.ExecutionMode;
import org.osama.task.Task;
import org.osama.task.TaskRepository;
import org.osama.task.TaskService;
import org.osama.requests.NewTaskRequest;
import org.osama.task.recurrence.TaskRecurrenceFrequency;
import org.osama.task.recurrence.TaskSeriesService;
import org.osama.user.User;
import org.osama.user.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
@Execution(ExecutionMode.SAME_THREAD)
class StatLinkedSeriesTest {

    private static final String USER_ID = "stat-linked-series-user";

    @Autowired private StatService statService;
    @Autowired private StatEntryRepository entryRepository;
    @Autowired private TaskRepository taskRepository;
    @Autowired private TaskService taskService;
    @Autowired private UserRepository userRepository;
    @Autowired private StatLinkedTasksService linkedTasksService;
    @Autowired private TaskSeriesService taskSeriesService;

    @BeforeEach
    void setUp() {
        userRepository.save(User.builder()
                .id(USER_ID).email("linked@test.com").firstName("Linked").lastName("Series")
                .username("linkedseries").active(true).build());
    }

    @Test
    void deletingTheWholeRepeatingTaskKeepsEveryStatEntry() {
        StatDefinition definition = dailyStat("Stretch");
        String seriesId = definition.getRecurringTaskSeriesId();
        Task todayTask = occurrenceOn(seriesId, LocalDate.now(ZoneId.of("UTC")));
        LocalDate yesterday = LocalDate.now(ZoneId.of("UTC")).minusDays(1);
        statService.recordEntry(definition.getId(), yesterday, 1.0, USER_ID);

        taskService.deleteTask(todayTask.getTaskId(), USER_ID);

        assertEquals(1.0, entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                definition.getId(), USER_ID, yesterday).orElseThrow().getValue());
        assertTrue(entryRepository.findAllByStatDefinitionIdAndUserId(definition.getId(), USER_ID)
                        .stream().noneMatch(entry -> entry.getValue() == 0.0),
                "no day may turn into a No because the repeating task was deleted");
    }

    @Test
    void deletingOneOccurrenceStillRecordsNoForThatDay() {
        StatDefinition definition = dailyStat("Walk");
        LocalDate today = LocalDate.now(ZoneId.of("UTC"));
        Task todayTask = occurrenceOn(definition.getRecurringTaskSeriesId(), today);

        taskService.deleteTaskOccurrence(todayTask.getTaskId(), USER_ID);

        assertEquals(0.0, entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                definition.getId(), USER_ID, today).orElseThrow().getValue());
    }

    @Test
    void deletingUpcomingOccurrencesDoesNotRecordNoForFutureDays() {
        StatDefinition definition = dailyStat("Journal");

        statService.deleteRecurringTaskFutureOccurrences(definition.getId(), USER_ID);

        assertTrue(entryRepository.findAllByStatDefinitionIdAndUserId(definition.getId(), USER_ID).isEmpty());
    }

    @Test
    void changingADailyScheduleToWeeklyDaysLeavesOnlyThoseDaysUpcoming() {
        StatDefinition definition = dailyStat("Gym");

        statService.updateRecurringTask(definition.getId(), USER_ID, "UTC",
                TaskRecurrenceFrequency.CUSTOM, List.of(DayOfWeek.MONDAY, DayOfWeek.THURSDAY), "07:00");

        Set<DayOfWeek> upcomingDays = Set.copyOf(upcoming(definition.getRecurringTaskSeriesId()).stream()
                .map(task -> task.getScheduledPerformDateTime().getDayOfWeek())
                .toList());
        assertEquals(Set.of(DayOfWeek.MONDAY, DayOfWeek.THURSDAY), upcomingDays);
    }

    @Test
    void connectedTasksListTheStatsOwnRepeatingTask() {
        StatDefinition definition = dailyStat("Floss");

        StatLinkedTasksResponse linked = linkedTasksService.linkedTasks(definition.getId(), ZoneId.of("UTC"), USER_ID);

        assertEquals(1, linked.series().size());
        StatLinkedTasksResponse.Series series = linked.series().get(0);
        assertEquals(definition.getRecurringTaskSeriesId(), series.seriesId());
        assertEquals(StatTaskLinkReason.REPEATING_TASK, series.reason());
        assertTrue(series.statsOwnRepeatingTask());
        assertEquals(TaskRecurrenceFrequency.DAILY, series.recurrenceFrequency());
        assertTrue(series.upcomingCount() > 0);
    }

    @Test
    void connectedTasksShowARepeatingTaskThatCountsOnlyBecauseOfItsName() {
        StatDefinition definition = statService.createDefinition("Read", null, StatType.BOOLEAN, null, null,
                StatMorality.NEUTRAL, null, false, USER_ID);
        statService.linkFocusTask(definition.getId(), "Read", USER_ID);
        NewTaskRequest request = new NewTaskRequest();
        request.setName("Read");
        request.setScheduledPerformDateTime(LocalDate.now(ZoneId.of("UTC")).atTime(23, 59).toString());
        request.setRecurrenceFrequency(TaskRecurrenceFrequency.DAILY);
        request.setTimeZone("UTC");
        String seriesId = taskSeriesService.createSeries(request, USER_ID).getTaskSeriesId();

        StatLinkedTasksResponse linked = linkedTasksService.linkedTasks(definition.getId(), ZoneId.of("UTC"), USER_ID);

        assertEquals(List.of(seriesId), linked.series().stream().map(StatLinkedTasksResponse.Series::seriesId).toList());
        assertEquals(StatTaskLinkReason.SAME_NAME, linked.series().get(0).reason());
        assertFalse(linked.series().get(0).statsOwnRepeatingTask());
    }

    @Test
    void anOldSameNameRepeatingTaskIsShownAsNotCountingOnceTheStatHasItsOwn() {
        StatDefinition definition = statService.createDefinition("Run", null, StatType.BOOLEAN, null, null,
                StatMorality.NEUTRAL, null, false, USER_ID);
        statService.linkFocusTask(definition.getId(), "Run", USER_ID);
        NewTaskRequest request = new NewTaskRequest();
        request.setName("Run");
        request.setScheduledPerformDateTime(LocalDate.now(ZoneId.of("UTC")).atTime(23, 59).toString());
        request.setRecurrenceFrequency(TaskRecurrenceFrequency.DAILY);
        request.setTimeZone("UTC");
        String oldDailySeriesId = taskSeriesService.createSeries(request, USER_ID).getTaskSeriesId();
        StatDefinition withOwnTask = statService.createRecurringTask(definition.getId(), USER_ID, "UTC",
                TaskRecurrenceFrequency.CUSTOM, List.of(DayOfWeek.TUESDAY), "07:00", 3, "Run");

        StatLinkedTasksResponse linked = linkedTasksService.linkedTasks(definition.getId(), ZoneId.of("UTC"), USER_ID);

        assertEquals(List.of(withOwnTask.getRecurringTaskSeriesId()),
                linked.series().stream().map(StatLinkedTasksResponse.Series::seriesId).toList());
        assertEquals(List.of(oldDailySeriesId),
                linked.lookalikeSeries().stream().map(StatLinkedTasksResponse.Series::seriesId).toList());
        assertNull(linked.lookalikeSeries().get(0).reason());
    }

    @Test
    void connectedTasksListPlannedOneOffTasksFromToday() {
        StatDefinition definition = statService.createDefinition("Swim", null, StatType.BOOLEAN, null, null,
                StatMorality.NEUTRAL, null, false, USER_ID);
        LocalDate nextWeek = LocalDate.now(ZoneId.of("UTC")).plusWeeks(1);
        statService.replaceWeeklyTaskSchedule(definition.getId(), "Swim", List.of(DayOfWeek.WEDNESDAY), "18:00",
                3, "UTC", nextWeek, 1, USER_ID);

        StatLinkedTasksResponse linked = linkedTasksService.linkedTasks(definition.getId(), ZoneId.of("UTC"), USER_ID);

        assertTrue(linked.series().isEmpty());
        assertEquals(1, linked.tasks().size());
        assertEquals(StatTaskLinkReason.PLANNED, linked.tasks().get(0).reason());
        assertEquals(DayOfWeek.WEDNESDAY, linked.tasks().get(0).scheduledAt().getDayOfWeek());
    }

    private StatDefinition dailyStat(String name) {
        StatDefinition definition = statService.createDefinition(name, null, StatType.BOOLEAN, null, null,
                StatMorality.NEUTRAL, null, false, USER_ID);
        return statService.createRecurringTask(definition.getId(), USER_ID, "UTC",
                TaskRecurrenceFrequency.DAILY, null, "23:59");
    }

    private Task occurrenceOn(String seriesId, LocalDate date) {
        return taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(seriesId).stream()
                .filter(task -> date.equals(task.getSeriesOccurrenceAt().toLocalDate()))
                .findFirst().orElseThrow();
    }

    private List<Task> upcoming(String seriesId) {
        LocalDateTime now = LocalDateTime.now(ZoneId.of("UTC"));
        return taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(seriesId).stream()
                .filter(task -> !task.isSkipped() && !task.isCompleted())
                .filter(task -> task.getScheduledPerformDateTime().isAfter(now))
                .toList();
    }
}
