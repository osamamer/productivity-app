package org.osama.task.recurrence;

import org.junit.jupiter.api.Test;
import org.osama.requests.NewTaskRequest;
import org.osama.requests.UpdateTaskRequest;
import org.osama.stat.StatDefinition;
import org.osama.stat.StatEntry;
import org.osama.stat.StatEntryRepository;
import org.osama.stat.StatMorality;
import org.osama.stat.StatService;
import org.osama.stat.StatType;
import org.osama.task.Task;
import org.osama.task.TaskRepository;
import org.osama.task.TaskService;
import org.osama.user.User;
import org.osama.user.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class LeftoverDailyTaskCleanupTest {
    private static final String USER_ID = "leftover-cleanup-user";

    @Autowired private LeftoverDailyTaskCleanup cleanup;
    @Autowired private TaskSeriesService taskSeriesService;
    @Autowired private TaskRepository taskRepository;
    @Autowired private TaskService taskService;
    @Autowired private UserRepository userRepository;
    @Autowired private StatService statService;
    @Autowired private StatEntryRepository statEntryRepository;

    private void user(boolean autoDelete) {
        user(autoDelete, false);
    }

    private void user(boolean autoDelete, boolean recordNo) {
        userRepository.save(User.builder()
                .id(USER_ID)
                .email("leftover@test.com")
                .firstName("Left")
                .lastName("Over")
                .username("leftover")
                .active(true)
                .autoDeleteLeftoverDailyTasks(autoDelete)
                .recordNoForMissedTasks(recordNo)
                .build());
    }

    private String series(TaskRecurrenceFrequency frequency, LocalDateTime start) {
        NewTaskRequest request = new NewTaskRequest();
        request.setName("Stretch");
        request.setScheduledPerformDateTime(start.toString());
        request.setImportance(3);
        request.setRecurrenceFrequency(frequency);
        return taskSeriesService.createSeries(request, USER_ID).getTaskSeriesId();
    }

    private List<LocalDate> daysBeforeToday(String seriesId) {
        return taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(seriesId).stream()
                .map(task -> task.getScheduledPerformDateTime().toLocalDate())
                .filter(date -> date.isBefore(LocalDate.now()))
                .toList();
    }

    private static LocalDateTime daysAgo(int days) {
        return LocalDate.now().minusDays(days).atTime(9, 0);
    }

    @Test
    void removesMissedDaysOfADailyTaskAndKeepsTheDoneOnesAndToday() {
        user(true);
        String seriesId = series(TaskRecurrenceFrequency.DAILY, daysAgo(3));
        Task done = taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(seriesId).get(0);
        UpdateTaskRequest complete = new UpdateTaskRequest();
        complete.setCompleted(true);
        taskService.updateTask(done.getTaskId(), complete, USER_ID);

        cleanup.clean(USER_ID);
        taskSeriesService.expandActiveSeries();

        assertEquals(List.of(done.getScheduledPerformDateTime().toLocalDate()), daysBeforeToday(seriesId));
        assertEquals(1, taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(seriesId).stream()
                .filter(task -> task.getScheduledPerformDateTime().toLocalDate().equals(LocalDate.now()))
                .count());
    }

    @Test
    void leavesTasksThatDoNotRepeatDaily() {
        user(true);
        String seriesId = series(TaskRecurrenceFrequency.WEEKLY, daysAgo(14));

        cleanup.clean(USER_ID);

        assertEquals(2, daysBeforeToday(seriesId).size());
    }

    @Test
    void leavesEverythingWhenTheSettingIsOff() {
        user(false);
        String seriesId = series(TaskRecurrenceFrequency.DAILY, daysAgo(3));

        cleanup.clean(USER_ID);

        assertEquals(3, daysBeforeToday(seriesId).size());
    }

    /** The values logged for a stat whose daily task was missed on the last three days. */
    private List<Double> valuesAfterMissingThreeDays() {
        StatDefinition stat = statService.createDefinition("Stretched", null, StatType.BOOLEAN, null, null,
                StatMorality.NEUTRAL, null, false, USER_ID);
        String seriesId = series(TaskRecurrenceFrequency.DAILY, daysAgo(3));
        stat.setRecurringTaskSeriesId(seriesId);

        cleanup.clean(USER_ID);

        assertEquals(List.of(), daysBeforeToday(seriesId));
        return statEntryRepository.findAllByStatDefinitionIdAndUserId(stat.getId(), USER_ID).stream()
                .map(StatEntry::getValue)
                .toList();
    }

    @Test
    void leavesLinkedStatsEmptyByDefault() {
        user(true);

        assertEquals(List.of(), valuesAfterMissingThreeDays());
    }

    @Test
    void recordsNoOnLinkedStatsWhenAskedTo() {
        user(true, true);

        assertEquals(List.of(0.0, 0.0, 0.0), valuesAfterMissingThreeDays());
    }
}
