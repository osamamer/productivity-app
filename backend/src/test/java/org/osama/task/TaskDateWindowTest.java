package org.osama.task;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.parallel.Execution;
import org.junit.jupiter.api.parallel.ExecutionMode;
import org.osama.requests.NewTaskRequest;
import org.osama.requests.UpdateTaskRequest;
import org.osama.user.User;
import org.osama.user.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
@Execution(ExecutionMode.SAME_THREAD)
class TaskDateWindowTest {
    private static final String USER_ID = "task-window-test-user";

    @Autowired private TaskService taskService;
    @Autowired private UserRepository userRepository;

    @BeforeEach
    void setUp() {
        userRepository.save(User.builder().id(USER_ID).email("task-window@test.com").firstName("Task")
                .lastName("Window").username("taskwindowuser").active(true).build());
    }

    @Test
    void aTaskCanBeCreatedToBeDoneOnAnyDayOfARange() {
        Task task = create("2026-12-07T10:00:00", "2026-12-10");

        assertEquals(LocalDate.of(2026, 12, 10), task.getScheduledEndDate());
    }

    @Test
    void aRangeEndingOnItsFirstDayIsAnOrdinaryTask() {
        assertNull(create("2026-12-07T10:00:00", "2026-12-07").getScheduledEndDate());
    }

    @Test
    void aRangeCannotEndBeforeItStartsOrExistWithoutADate() {
        assertThrows(IllegalArgumentException.class, () -> create("2026-12-07T10:00:00", "2026-12-06"));
        assertThrows(IllegalArgumentException.class, () -> create(null, "2026-12-10"));
    }

    @Test
    void movingATaskWithoutSayingTheEndMakesItAOneDayTask() {
        Task task = create("2026-12-07T10:00:00", "2026-12-10");
        UpdateTaskRequest move = new UpdateTaskRequest();
        move.setScheduledPerformDateTime("2026-12-12T10:00:00");

        assertNull(taskService.updateTask(task.getTaskId(), move, USER_ID).orElseThrow().getScheduledEndDate());
    }

    @Test
    void renamingATaskKeepsItsRange() {
        Task task = create("2026-12-07T10:00:00", "2026-12-10");
        UpdateTaskRequest rename = new UpdateTaskRequest();
        rename.setName("Renew passport soon");

        assertEquals(LocalDate.of(2026, 12, 10),
                taskService.updateTask(task.getTaskId(), rename, USER_ID).orElseThrow().getScheduledEndDate());
    }

    @Test
    void theWhenPopupCanWidenOrClearARange() {
        Task task = create("2026-12-07T10:00:00", null);
        UpdateTaskRequest widen = new UpdateTaskRequest();
        widen.setScheduledPerformDateTime("2026-12-08T10:00:00");
        widen.setScheduledEndDate("2026-12-11");
        assertEquals(LocalDate.of(2026, 12, 11),
                taskService.updateTask(task.getTaskId(), widen, USER_ID).orElseThrow().getScheduledEndDate());

        UpdateTaskRequest clear = new UpdateTaskRequest();
        clear.setScheduledEndDate(null);
        assertNull(taskService.updateTask(task.getTaskId(), clear, USER_ID).orElseThrow().getScheduledEndDate());
    }

    private Task create(String scheduled, String end) {
        NewTaskRequest request = new NewTaskRequest();
        request.setName("Renew passport");
        request.setScheduledPerformDateTime(scheduled);
        request.setScheduledEndDate(end);
        return taskService.createTask(request, USER_ID);
    }
}
