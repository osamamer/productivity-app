package org.osama.stat;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.parallel.Execution;
import org.junit.jupiter.api.parallel.ExecutionMode;
import org.osama.requests.NewTaskRequest;
import org.osama.task.Task;
import org.osama.task.TaskRepository;
import org.osama.task.TaskService;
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
import java.time.temporal.TemporalAdjusters;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
@Execution(ExecutionMode.SAME_THREAD)
class StatWeeklyTaskScheduleTest {

    private static final String USER_ID = "stat-weekly-schedule-test-user";
    private static final String ZONE = "UTC";

    @Autowired private StatService statService;
    @Autowired private StatTaskLinkService statTaskLinkService;
    @Autowired private TaskService taskService;
    @Autowired private TaskRepository taskRepository;
    @Autowired private UserRepository userRepository;

    @BeforeEach
    void setUp() {
        userRepository.save(User.builder()
                .id(USER_ID).email("weekly-schedule@test.com").firstName("Weekly").lastName("Schedule")
                .username("weeklyschedule").active(true).build());
    }

    @Test
    void currentWeekScheduleSeparatesPastPlannedDaysFromUpcomingDays() {
        StatDefinition definition = booleanStat("Workout");
        LocalDate today = LocalDate.now(ZoneId.of(ZONE));
        LocalDate thisWeekStart = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.SUNDAY));
        LocalDateTime now = LocalDateTime.now(ZoneId.of(ZONE));

        // Past task in this week (or earlier today if today is Sunday).
        LocalDateTime pastTime = today.equals(thisWeekStart)
                ? now.minusMinutes(10).withSecond(0).withNano(0)
                : thisWeekStart.atTime(9, 0);
        if (pastTime.toLocalDate().isBefore(thisWeekStart)) {
            pastTime = thisWeekStart.atStartOfDay();
        }
        Task pastTask = createLinkedTask(definition, "Workout", pastTime, 6, thisWeekStart);
        pastTask.setCompleted(true);
        taskRepository.save(pastTask);

        // Future task in this week (if today is Saturday late, use next week to test upcoming separation cleanly).
        LocalDate saturday = thisWeekStart.plusDays(6);
        LocalDateTime futureTime = saturday.atTime(23, 59);
        boolean hasFutureSlotThisWeek = futureTime.isAfter(now) && !pastTime.toLocalDate().equals(saturday);
        if (hasFutureSlotThisWeek) {
            createLinkedTask(definition, "Workout", futureTime, 6, thisWeekStart);
        }

        StatWeeklyTaskScheduleResponse response = statService.getWeeklyTaskSchedule(
                definition.getId(), ZONE, thisWeekStart, USER_ID);

        assertEquals(thisWeekStart, response.weekStartDate());
        assertTrue(response.pastDaysOfWeek().contains(pastTime.getDayOfWeek()));
        if (hasFutureSlotThisWeek) {
            assertEquals(List.of(DayOfWeek.SATURDAY), response.daysOfWeek());
            assertFalse(response.pastDaysOfWeek().contains(DayOfWeek.SATURDAY));
        }
    }

    @Test
    void readingAPastWeekReturnsWhatWasPlannedThatWeek() {
        StatDefinition definition = booleanStat("Read");
        LocalDate today = LocalDate.now(ZoneId.of(ZONE));
        LocalDate lastWeekStart = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.SUNDAY)).minusWeeks(1);

        Task monday = createLinkedTask(definition, "Read chapter", lastWeekStart.plusDays(1).atTime(18, 30), 6, lastWeekStart);
        monday.setCompleted(true);
        taskRepository.save(monday);
        createLinkedTask(definition, "Read chapter", lastWeekStart.plusDays(4).atTime(18, 30), 6, lastWeekStart);

        Task skippedWednesday = createLinkedTask(definition, "Read chapter", lastWeekStart.plusDays(3).atTime(18, 30), 6, lastWeekStart);
        skippedWednesday.setSkipped(true);
        taskRepository.save(skippedWednesday);

        StatWeeklyTaskScheduleResponse response = statService.getWeeklyTaskSchedule(
                definition.getId(), ZONE, lastWeekStart.plusDays(2), USER_ID);

        assertEquals(lastWeekStart, response.weekStartDate());
        assertTrue(response.daysOfWeek().isEmpty());
        assertEquals(List.of(DayOfWeek.MONDAY, DayOfWeek.THURSDAY), response.pastDaysOfWeek());
        assertEquals("Read chapter", response.taskName());
        assertEquals("18:30", response.timeOfDay());
        assertEquals(6, response.importance());
    }

    @Test
    void replacingAPastWeekScheduleIsStillRejected() {
        StatDefinition definition = booleanStat("Meditate");
        LocalDate lastWeekStart = LocalDate.now(ZoneId.of(ZONE))
                .with(TemporalAdjusters.previousOrSame(DayOfWeek.SUNDAY))
                .minusWeeks(1);

        assertThrows(IllegalArgumentException.class, () -> statService.replaceWeeklyTaskSchedule(
                definition.getId(), "Meditate", List.of(DayOfWeek.MONDAY), "08:00",
                3, ZONE, lastWeekStart, 1, USER_ID));
    }

    private StatDefinition booleanStat(String name) {
        return statService.createDefinition(name, null, StatType.BOOLEAN, null, null,
                StatMorality.GOOD, null, false, USER_ID);
    }

    private Task createLinkedTask(StatDefinition definition, String name, LocalDateTime at,
                                  int importance, LocalDate weekStart) {
        NewTaskRequest request = new NewTaskRequest();
        request.setName(name);
        request.setDescription("");
        request.setScheduledPerformDateTime(at.toString());
        request.setImportance(importance);
        request.setTimeZone(ZONE);
        Task task = taskService.createTask(request, USER_ID);
        statTaskLinkService.linkCreatedWeeklyTaskToStat(task, definition, weekStart);
        return taskRepository.findById(task.getTaskId()).orElseThrow();
    }
}
