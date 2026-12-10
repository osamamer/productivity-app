package org.osama;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.osama.stat.StatDefinition;
import org.osama.stat.StatService;
import org.osama.stat.StatType;
import org.osama.stat.StatWeekPlanService;
import org.osama.task.Task;
import org.osama.task.TaskRepository;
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
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class StatWeekPlanTest {
    private static final String TEST_USER_ID = "stat-week-plan-test-user";
    private static final String ZONE = "UTC";

    @Autowired private StatService statService;
    @Autowired private StatWeekPlanService weekPlanService;
    @Autowired private TaskRepository taskRepository;
    @Autowired private UserRepository userRepository;

    private LocalDate nextWeek;

    @BeforeEach
    void setUp() {
        userRepository.save(User.builder()
                .id(TEST_USER_ID)
                .email("stat-week-plan@test.com")
                .firstName("Week")
                .lastName("Plan")
                .username("statweekplan")
                .active(true)
                .build());
        nextWeek = LocalDate.now(ZoneId.of(ZONE)).with(TemporalAdjusters.next(DayOfWeek.SUNDAY));
    }

    private String at(int dayOffset, int hour) {
        return nextWeek.plusDays(dayOffset).atTime(hour, 0).toString();
    }

    private List<LocalDateTime> plannedTimes(StatDefinition stat) {
        return taskRepository.findAllByLinkedStatDefinitionIdAndStatScheduleWeekStartAndUserId(stat.getId(), nextWeek, TEST_USER_ID)
                .stream()
                .map(Task::getScheduledPerformDateTime)
                .sorted()
                .toList();
    }

    @Test
    void eachPlannedStatGetsATaskAtItsOwnDayAndTime() {
        StatDefinition gym = statService.createDefinition("Gym", null, StatType.BOOLEAN, null, null, TEST_USER_ID);

        weekPlanService.replaceWeekPlan(nextWeek, ZONE, Map.of(gym.getId(), List.of(at(1, 7), at(3, 18))), TEST_USER_ID);

        assertThat(plannedTimes(gym)).containsExactly(
                nextWeek.plusDays(1).atTime(7, 0), nextWeek.plusDays(3).atTime(18, 0));
        assertThat(taskRepository.findAllByLinkedStatDefinitionIdAndUserId(gym.getId(), TEST_USER_ID))
                .allSatisfy(task -> assertThat(task.getName()).isEqualTo("Gym"));
    }

    @Test
    void planningAgainKeepsTasksThatStayAndReplacesTheRest() {
        StatDefinition gym = statService.createDefinition("Gym", null, StatType.BOOLEAN, null, null, TEST_USER_ID);
        weekPlanService.replaceWeekPlan(nextWeek, ZONE, Map.of(gym.getId(), List.of(at(1, 7), at(3, 18))), TEST_USER_ID);
        String keptId = taskRepository.findAllByLinkedStatDefinitionIdAndUserId(gym.getId(), TEST_USER_ID).stream()
                .filter(task -> task.getScheduledPerformDateTime().getHour() == 7)
                .findFirst().orElseThrow().getTaskId();

        weekPlanService.replaceWeekPlan(nextWeek, ZONE, Map.of(gym.getId(), List.of(at(1, 7), at(5, 9))), TEST_USER_ID);

        assertThat(plannedTimes(gym)).containsExactly(
                nextWeek.plusDays(1).atTime(7, 0), nextWeek.plusDays(5).atTime(9, 0));
        assertThat(taskRepository.findAllByLinkedStatDefinitionIdAndUserId(gym.getId(), TEST_USER_ID))
                .extracting(Task::getTaskId).contains(keptId);
    }

    @Test
    void aStatListedWithNoTimesHasItsWeekCleared() {
        StatDefinition gym = statService.createDefinition("Gym", null, StatType.BOOLEAN, null, null, TEST_USER_ID);
        weekPlanService.replaceWeekPlan(nextWeek, ZONE, Map.of(gym.getId(), List.of(at(2, 8))), TEST_USER_ID);

        weekPlanService.replaceWeekPlan(nextWeek, ZONE, Map.of(gym.getId(), List.of()), TEST_USER_ID);

        assertThat(plannedTimes(gym)).isEmpty();
    }

    @Test
    void timesOutsideThePlannedWeekAreRefused() {
        StatDefinition gym = statService.createDefinition("Gym", null, StatType.BOOLEAN, null, null, TEST_USER_ID);

        assertThatThrownBy(() -> weekPlanService.replaceWeekPlan(nextWeek, ZONE, Map.of(gym.getId(), List.of(at(7, 8))), TEST_USER_ID))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void plannedTasksRememberHowLongTheyTakeAndKeptTasksTakeANewDuration() {
        StatDefinition gym = statService.createDefinition("Gym", null, StatType.BOOLEAN, null, null, TEST_USER_ID);
        weekPlanService.replaceWeekPlanItems(nextWeek, ZONE, Map.of(gym.getId(), List.of(
                new StatWeekPlanService.PlannedTime(at(1, 7), 90))), TEST_USER_ID);
        Task planned = taskRepository.findAllByLinkedStatDefinitionIdAndUserId(gym.getId(), TEST_USER_ID).get(0);
        assertThat(planned.getPlannedDurationMinutes()).isEqualTo(90);

        weekPlanService.replaceWeekPlanItems(nextWeek, ZONE, Map.of(gym.getId(), List.of(
                new StatWeekPlanService.PlannedTime(at(1, 7), 30))), TEST_USER_ID);

        List<Task> tasks = taskRepository.findAllByLinkedStatDefinitionIdAndUserId(gym.getId(), TEST_USER_ID);
        assertThat(tasks).singleElement().satisfies(task -> {
            assertThat(task.getTaskId()).isEqualTo(planned.getTaskId());
            assertThat(task.getPlannedDurationMinutes()).isEqualTo(30);
        });
    }

    @Test
    void durationsOutsideFifteenMinutesToTwelveHoursAreRefused() {
        StatDefinition gym = statService.createDefinition("Gym", null, StatType.BOOLEAN, null, null, TEST_USER_ID);

        assertThatThrownBy(() -> weekPlanService.replaceWeekPlanItems(nextWeek, ZONE, Map.of(gym.getId(), List.of(
                new StatWeekPlanService.PlannedTime(at(1, 7), 5))), TEST_USER_ID))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void onlyTrueOrFalseStatsCanBePlanned() {
        StatDefinition sleep = statService.createDefinition("Sleep", null, StatType.DURATION, null, null, TEST_USER_ID);

        assertThatThrownBy(() -> weekPlanService.replaceWeekPlan(nextWeek, ZONE, Map.of(sleep.getId(), List.of(at(1, 8))), TEST_USER_ID))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
