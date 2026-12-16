package org.osama.alarm;

import org.junit.jupiter.api.Test;
import org.osama.requests.NewTaskRequest;
import org.osama.task.TaskService;
import org.osama.user.User;
import org.osama.user.UserRepository;
import org.osama.reminder.NotificationType;
import org.osama.reminder.ReminderRepository;
import jakarta.persistence.EntityManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;
import java.time.*;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class AlarmTest {
    @Autowired AlarmPreferenceService preferences;
    @Autowired UpcomingAlarmPlanner planner;
    @Autowired AlarmHandledService handled;
    @Autowired UserRepository users;
    @Autowired TaskService tasks;
    @Autowired ReminderRepository reminders;
    @Autowired AlarmSettingService settings;
    @Autowired EntityManager em;

    @Test
    void presentationDoesNotCancelEscalationButOpeningDoes() {
        String owner = "alarm-test";
        users.save(User.builder().id(owner).email("alarm@example.test").firstName("Test")
                .lastName("User").username(owner).active(true).build());
        Instant now = Instant.now().truncatedTo(java.time.temporal.ChronoUnit.SECONDS);
        NewTaskRequest request = new NewTaskRequest();
        request.setName("Call");
        request.setTimeZone("UTC");
        request.setScheduledPerformDateTime(now.plusSeconds(3600).atOffset(ZoneOffset.UTC).toLocalDateTime().toString());
        request.setReminderMinutesBefore(5);
        String id = tasks.createTask(request, owner).getTaskId();
        em.flush();
        em.clear();
        settings.setForTask(id, new AlarmSettingRequest(AlarmKind.ALARM, null, AlarmOptions.DEFAULTS,
                AlarmSettingScope.OCCURRENCE, null), owner);
        var direct = planner.upcoming(owner, now, 1).alarms().getFirst();
        assertEquals(UpcomingAlarmSource.TASK, direct.source());
        settings.setForTask(id, new AlarmSettingRequest(AlarmKind.NOTIFICATION, 10, null,
                AlarmSettingScope.OCCURRENCE, null), owner);
        var reminder = reminders.findByTaskIdAndNotificationType(id, NotificationType.TASK_REMINDER).orElseThrow();
        reminder.setAcknowledgedAt(direct.at());
        var escalation = planner.upcoming(owner, direct.at(), 1).alarms().getFirst();
        assertEquals(direct.at().plusSeconds(600), escalation.at());
        handled.reminderOpened(reminder.getReminderId(), "other");
        assertEquals(1, planner.upcoming(owner, direct.at(), 1).alarms().size());
        handled.reminderOpened(reminder.getReminderId(), owner);
        assertTrue(planner.upcoming(owner, direct.at(), 1).alarms().isEmpty());
    }

    @Test
    void skipOnlyAffectsOneAccountAndOneMorning() {
        Instant now = LocalDate.now(ZoneOffset.UTC).atTime(3, 0).toInstant(ZoneOffset.UTC);
        var request = new AlarmPreferenceDto(null, null, true, LocalTime.of(7, 0),
                List.of(), false, List.of(), "Asia/Amman", null, null);
        preferences.save(request, "a");
        preferences.save(request, "b");
        var first = planner.upcoming("a", now, 2).alarms().getFirst();
        assertEquals(now.plusSeconds(3600), first.at());
        handled.record(first.key(), AlarmHandledAction.SKIPPED, "a");
        assertEquals(1, planner.upcoming("a", now, 2).alarms().size());
        assertEquals(2, planner.upcoming("b", now, 2).alarms().size());
        handled.unskip(first.key(), "a");
        assertEquals(2, planner.upcoming("a", now, 2).alarms().size());
    }

    @Test
    void bedtimeAfterMidnightUsesPreviousEvening() {
        var now = Instant.parse("2026-12-16T00:00:00Z");
        var rings = EveningAlarmTimes.bedtimes(LocalTime.of(1, 0), List.of(DayOfWeek.TUESDAY),
                ZoneOffset.UTC, now, now.plusSeconds(86400));
        assertEquals(LocalDate.parse("2026-12-15"), rings.getFirst().date());
    }

    @Test
    void partialOverridesInheritAndValidate() {
        var options = new AlarmOptions(null, 50, null, null, null, null, null);
        assertEquals(AlarmSound.CHIME, options.merge(AlarmOptions.DEFAULTS).sound());
        assertThrows(IllegalArgumentException.class, () ->
                new AlarmOptions(null, 101, null, null, null, null, null).validated());
    }
}
