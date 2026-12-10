package org.osama.task.recurrence;

import org.junit.jupiter.api.Test;
import org.osama.requests.NewTaskRequest;
import org.osama.requests.UpdateTaskRequest;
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

    private void user(boolean autoDelete) {
        userRepository.save(User.builder()
                .id(USER_ID)
                .email("leftover@test.com")
                .firstName("Left")
                .lastName("Over")
                .username("leftover")
                .active(true)
                .autoDeleteLeftoverDailyTasks(autoDelete)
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
}
