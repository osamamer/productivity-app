package org.osama.evening;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.parallel.Execution;
import org.junit.jupiter.api.parallel.ExecutionMode;
import org.osama.reminder.NotificationService;
import org.osama.reminder.Reminder;
import org.osama.reminder.ReminderRepository;
import org.osama.user.User;
import org.osama.user.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
@Execution(ExecutionMode.SAME_THREAD)
class EveningServiceTest {
    private static final String USER_ID = "evening-user";
    private static final LocalDate DATE = LocalDate.of(2026, 12, 2);

    @Autowired private EveningService eveningService;
    @Autowired private EveningPreferenceRepository preferenceRepository;
    @Autowired private EveningRepository eveningRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private ReminderRepository reminderRepository;
    @Autowired private NotificationService notificationService;

    @BeforeEach
    void setUp() {
        User user = User.builder()
                .id(USER_ID)
                .keycloakId(USER_ID + "-keycloak")
                .email(USER_ID + "@example.com")
                .firstName("Evening")
                .lastName("Tester")
                .username(USER_ID)
                .active(true)
                .build();
        userRepository.save(user);
    }

    // Settings

    @Test
    void theEveningIsOffUntilItIsTurnedOn() {
        assertThat(eveningService.get(DATE, USER_ID).preference().enabled()).isFalse();
        assertThat(eveningService.isProtected(USER_ID, Instant.parse("2026-12-02T23:00:00Z"))).isFalse();
    }

    @Test
    void bedtimeMayBeAfterMidnightButNotBeforeTheEveningStarts() {
        assertThat(turnOn("20:30", "00:30").bedtime()).isEqualTo(LocalTime.of(0, 30));
        assertThatThrownBy(() -> turnOn("20:30", "20:00")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void theEveningIsProtectedFromItsStartUntilFiveInTheMorning() {
        turnOn("20:30", "00:00");

        assertThat(protectedAt("2026-12-02T20:29:00Z")).isFalse();
        assertThat(protectedAt("2026-12-02T20:30:00Z")).isTrue();
        assertThat(protectedAt("2026-12-03T04:59:00Z")).isTrue();
        assertThat(protectedAt("2026-12-03T05:00:00Z")).isFalse();
    }

    // Answers

    @Test
    void answersAreThereTheNextMorningAsThePreviousEvening() {
        eveningService.save(DATE, new EveningEntryDto(EveningAnswer.STRESSFUL, " Call the bank ", "Music",
                null, null, EveningLanding.LONGER, false), USER_ID);

        EveningEntryDto previous = eveningService.get(DATE.plusDays(1), USER_ID).previous();

        assertThat(previous.parkedNote()).isEqualTo("Call the bank");
        assertThat(previous.landing()).isEqualTo(EveningLanding.LONGER);
    }

    @Test
    void planningTheOneThingNeedsToSayWhatItIs() {
        EveningEntryDto entry = new EveningEntryDto(EveningAnswer.MISSED, null, null, " ",
                OneThingPlan.TOMORROW, null, false);

        assertThatThrownBy(() -> eveningService.save(DATE, entry, USER_ID))
                .isInstanceOf(IllegalArgumentException.class);
    }

    // Messages

    @Test
    void asksHalfAnHourBeforeTheEveningOnlyOnce() {
        turnOn("20:30", "00:00");

        runSchedulerAt("2026-12-02T19:59:00Z");
        assertThat(messages()).isEmpty();
        runSchedulerAt("2026-12-02T20:00:00Z");
        runSchedulerAt("2026-12-02T20:01:00Z");

        assertThat(messages()).containsExactly("How was today?");
    }

    @Test
    void theSoftLandingOfALateBedtimeComesAfterMidnight() {
        turnOn("20:30", "01:00");

        runSchedulerAt("2026-12-03T00:15:00Z");

        assertThat(messages()).containsExactly("Soft landing");
    }

    @Test
    void sendsNothingOnANightOut() {
        turnOn("20:30", "00:00");
        eveningService.save(DATE, new EveningEntryDto(EveningAnswer.OUT, null, null, null, null, null, false), USER_ID);

        runSchedulerAt("2026-12-02T20:00:00Z");
        runSchedulerAt("2026-12-02T23:15:00Z");

        assertThat(messages()).isEmpty();
    }

    @Test
    void doesNotAskAboutLastNightTheNextMorning() {
        turnOn("20:30", "00:00");
        runSchedulerAt("2026-11-01T20:00:00Z");

        assertThat(messages()).containsExactly("How was today?");
        assertThat(notificationService.getDue(USER_ID)).isEmpty();
    }

    private EveningPreferenceDto turnOn(String start, String bedtime) {
        return eveningService.savePreference(new EveningPreferenceDto(true, LocalTime.parse(start),
                LocalTime.parse(bedtime), "UTC"), USER_ID);
    }

    private boolean protectedAt(String instant) {
        return eveningService.isProtected(USER_ID, Instant.parse(instant));
    }

    private void runSchedulerAt(String instant) {
        new EveningScheduler(preferenceRepository, eveningRepository, userRepository, notificationService,
                Clock.fixed(Instant.parse(instant), ZoneOffset.UTC)).sendDueMessages();
    }

    private List<String> messages() {
        return reminderRepository.findAll().stream()
                .filter(reminder -> USER_ID.equals(reminder.getUser().getId()))
                .map(Reminder::getTitle)
                .toList();
    }
}
