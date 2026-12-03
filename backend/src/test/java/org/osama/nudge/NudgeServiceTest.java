package org.osama.nudge;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.parallel.Execution;
import org.junit.jupiter.api.parallel.ExecutionMode;
import org.osama.requests.NewTaskRequest;
import org.osama.requests.UpdateTaskRequest;
import org.osama.task.TaskService;
import org.osama.user.User;
import org.osama.user.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
@Execution(ExecutionMode.SAME_THREAD)
class NudgeServiceTest {
    private static final String USER_ID = "nudge-user";
    private static final LocalDate DATE = LocalDate.of(2026, 12, 2);

    @Autowired private NudgeService nudgeService;
    @Autowired private TaskService taskService;
    @Autowired private UserRepository userRepository;

    @BeforeEach
    void setUp() {
        userRepository.save(User.builder().id(USER_ID).keycloakId(USER_ID + "-keycloak")
                .email(USER_ID + "@example.com").firstName("Nudge").lastName("Tester")
                .username(USER_ID).active(true).build());
    }

    @Test
    void nothingIsShownUntilNudgesAreTurnedOn() {
        assertThat(nudgeService.show(DATE, NudgeKind.PATH, "path", USER_ID).recent()).isEmpty();
    }

    @Test
    void eachKindAppearsOnceADayAndTheDailyLimitHolds() {
        turnOn(2);
        nudgeService.show(DATE, NudgeKind.PATH, "path", USER_ID);
        nudgeService.show(DATE, NudgeKind.PATH, "other path", USER_ID);
        nudgeService.show(DATE, NudgeKind.FOR_ME, "task", USER_ID);
        NudgeResponse state = nudgeService.show(DATE, NudgeKind.DRIFT, "task", USER_ID);

        assertThat(state.recent()).extracting(NudgeResponse.NudgeDto::kind)
                .containsExactlyInAnyOrder(NudgeKind.PATH, NudgeKind.FOR_ME);
    }

    @Test
    void aKindIgnoredThreeTimesInARowTurnsItselfOffUntilItIsTurnedOnAgain() {
        turnOn(3);
        for (int day = 0; day < 3; day++) nudgeService.show(DATE.plusDays(day), NudgeKind.DRIFT, "task", USER_ID);

        NudgeResponse quiet = nudgeService.show(DATE.plusDays(3), NudgeKind.DRIFT, "task", USER_ID);
        assertThat(quiet.preference().drift()).isFalse();
        assertThat(quiet.preference().path()).isTrue();
        assertThat(quiet.recent()).hasSize(3);

        turnOn(3);
        assertThat(nudgeService.show(DATE.plusDays(3), NudgeKind.DRIFT, "task", USER_ID).recent()).hasSize(4);
    }

    @Test
    void anAnswerKeepsAKindOn() {
        turnOn(3);
        for (int day = 0; day < 3; day++) nudgeService.show(DATE.plusDays(day), NudgeKind.DRIFT, "task", USER_ID);
        nudgeService.answer(DATE.plusDays(1), NudgeKind.DRIFT, "BREAK", USER_ID);

        assertThat(nudgeService.show(DATE.plusDays(3), NudgeKind.DRIFT, "task", USER_ID).recent()).hasSize(4);
    }

    @Test
    void theMorningPickRemembersATaskOrNothing() {
        assertThat(nudgeService.get(DATE, USER_ID).morning()).isNull();
        assertThat(nudgeService.saveMorning(DATE, null, USER_ID).morning().taskId()).isNull();

        String taskId = createTask();
        assertThat(nudgeService.saveMorning(DATE, taskId, USER_ID).morning().taskId()).isEqualTo(taskId);
        assertThatThrownBy(() -> nudgeService.saveMorning(DATE, "someone-elses", USER_ID))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void aTaskMovedToALaterDayFourTimesIsListedAsPostponed() {
        String taskId = createTask();
        move(taskId, "2026-12-02T15:00:00");
        move(taskId, "2026-12-01T09:00:00");
        for (int day = 3; day <= 5; day++) move(taskId, "2026-12-0" + day + "T09:00:00");
        assertThat(nudgeService.get(DATE, USER_ID).postponedTasks()).isEmpty();

        move(taskId, "2026-12-06T09:00:00");
        assertThat(nudgeService.get(DATE, USER_ID).postponedTasks())
                .containsExactly(new NudgeResponse.PostponedTaskDto(taskId, "Tax papers", 4));
    }

    private void turnOn(int dailyLimit) {
        nudgeService.savePreference(new NudgePreferenceDto(true, dailyLimit, true, true, true, true), USER_ID);
    }

    private String createTask() {
        NewTaskRequest request = new NewTaskRequest();
        request.setName("Tax papers");
        request.setScheduledPerformDateTime("2026-12-02T09:00:00");
        return taskService.createTask(request, USER_ID).getTaskId();
    }

    private void move(String taskId, String dateTime) {
        UpdateTaskRequest request = new UpdateTaskRequest();
        request.setScheduledPerformDateTime(dateTime);
        taskService.updateTask(taskId, request, USER_ID).orElseThrow();
    }
}
