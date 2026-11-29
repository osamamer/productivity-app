package org.osama;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.parallel.Execution;
import org.junit.jupiter.api.parallel.ExecutionMode;
import org.osama.stat.*;
import org.osama.requests.NewTaskRequest;
import org.osama.requests.UpdateTaskRequest;
import org.osama.task.Task;
import org.osama.task.TaskDeletionReceipt;
import org.osama.task.TaskRepository;
import org.osama.task.TaskService;
import org.osama.task.recurrence.TaskRecurrenceFrequency;
import org.osama.task.recurrence.TaskSeries;
import org.osama.task.recurrence.TaskSeriesRepository;
import org.osama.task.recurrence.TaskSeriesService;
import org.osama.task.recurrence.TaskSeriesUpdateRequest;
import org.osama.session.task.TaskSession;
import org.osama.session.task.TaskSessionRepository;
import org.osama.user.User;
import org.osama.user.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
@Execution(ExecutionMode.SAME_THREAD)
public class StatServiceTest {

    private static final String TEST_USER_ID = "stat-test-user";

    @Autowired private StatService statService;
    @Autowired private StatEntryRepository entryRepository;
    @Autowired private StatDefinitionRepository definitionRepository;
    @Autowired private SecretStatsAccessRepository secretStatsAccessRepository;
    @Autowired private SecretStatsAccessService secretStatsAccessService;
    @Autowired private UserRepository userRepository;
    @Autowired private SystemStatProvisioningService provisioningService;
    @Autowired private TaskRepository taskRepository;
    @Autowired private TaskSessionRepository taskSessionRepository;
    @Autowired private TaskService taskService;
    @Autowired private TaskSeriesService taskSeriesService;
    @Autowired private TaskSeriesRepository taskSeriesRepository;

    @BeforeEach
    void setUp() {
        User testUser = User.builder()
                .id(TEST_USER_ID)
                .email("stat@test.com")
                .firstName("Stat")
                .lastName("Tester")
                .username("stattester")
                .active(true)
                .build();
        userRepository.save(testUser);
    }

    // --- BOOLEAN ---

    @Test
    void booleanStat_acceptsZero() {
        StatDefinition statDefinition = createStatDefinition(StatType.BOOLEAN, null, null);
        StatEntry entry = statService.recordEntry(statDefinition.getId(), LocalDate.now(), 0.0, TEST_USER_ID);
        assertEquals(0.0, entry.getValue());
  }

    @Test
    void booleanStat_acceptsOne() {
        StatDefinition statDefinition = createStatDefinition(StatType.BOOLEAN, null, null);
        StatEntry entry = statService.recordEntry(statDefinition.getId(), LocalDate.now(), 1.0, TEST_USER_ID);
        assertEquals(1.0, entry.getValue());
    }

    @Test
    void booleanStat_canBeMarkedNotPlannedWithoutBecomingNo() {
        StatDefinition statDefinition = createStatDefinition(StatType.BOOLEAN, null, null);
        LocalDate today = LocalDate.now();

        StatEntry entry = statService.recordEntry(
                statDefinition.getId(), today, null, StatEntryStatus.NOT_PLANNED, TEST_USER_ID);

        assertEquals(0.0, entry.getValue());
        assertEquals(StatEntryStatus.NOT_PLANNED, entry.getStatus());
        assertEquals(0, statService.getSummary(statDefinition.getId(), today, today, TEST_USER_ID)
                .periodYesCount());
    }

    @Test
    void nonBooleanStat_cannotBeMarkedNotPlanned() {
        StatDefinition statDefinition = createStatDefinition(StatType.NUMBER, null, null);

        assertThrows(IllegalArgumentException.class, () -> statService.recordEntry(
                statDefinition.getId(), LocalDate.now(), null,
                StatEntryStatus.NOT_PLANNED, TEST_USER_ID));
    }

    @Test
    void booleanStat_rejectsNonBinaryValue() {
        // Create definition first, THEN assert throws on the entry call only
        StatDefinition statDefinition = createStatDefinition(StatType.BOOLEAN, null, null);

        // The exception here taints the transaction — wrap in assertThrows cleanly
        assertThrows(IllegalArgumentException.class, () ->
                statService.recordEntry(statDefinition.getId(), LocalDate.now(), 0.6, TEST_USER_ID));
    }

    @Test
    void statEntry_persistsConfiguredCompanionInputValues() {
        StatDefinition definition = statService.createDefinition(
                "Workout", "description", StatType.NUMBER, null, null,
                StatMorality.NEUTRAL, null, false, TaskRecurrenceFrequency.DAILY,
                null, null, null, List.of(StatType.BOOLEAN, StatType.RANGE), TEST_USER_ID);
        LocalDate date = LocalDate.now();

        StatEntry saved = statService.recordEntry(definition.getId(), date, 35.0,
                StatEntryStatus.RECORDED,
                Map.of(StatType.BOOLEAN, 1.0, StatType.RANGE, 8.0), TEST_USER_ID);
        StatEntry reloaded = entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                definition.getId(), TEST_USER_ID, date).orElseThrow();
        StatDefinition reloadedDefinition = definitionRepository.findById(definition.getId()).orElseThrow();

        assertEquals(List.of(StatType.BOOLEAN, StatType.RANGE), reloadedDefinition.getAdditionalInputTypes());
        assertEquals(Map.of(StatType.BOOLEAN, 1.0, StatType.RANGE, 8.0), saved.getAdditionalValues());
        assertEquals(saved.getAdditionalValues(), reloaded.getAdditionalValues());

        StatEntry updated = statService.recordEntry(definition.getId(), date, 36.0,
                StatEntryStatus.RECORDED, null, TEST_USER_ID);
        assertEquals(Map.of(StatType.BOOLEAN, 1.0, StatType.RANGE, 8.0), updated.getAdditionalValues());
    }

    @Test
    void secretStatisticsRequireAnActiveGrantAndStayOutOfLockedBootstrapAndDateEntries() throws Exception {
        StatDefinition publicDefinition = createNamedStatDefinition("public-stat", StatType.NUMBER);
        StatDefinition secretDefinition = createNamedStatDefinition("secret-stat", StatType.NUMBER);
        statService.updateSecret(secretDefinition.getId(), true, TEST_USER_ID);
        LocalDate date = LocalDate.now();
        statService.recordEntry(publicDefinition.getId(), date, 4.0, TEST_USER_ID);
        statService.recordEntry(secretDefinition.getId(), date, 9.0, TEST_USER_ID);

        assertFalse(secretStatsAccessService.hasAccess(TEST_USER_ID, "unknown-token"));
        assertThrows(org.osama.exceptions.ResourceNotFoundException.class,
                () -> secretStatsAccessService.requireDefinitionAccess(
                        secretDefinition.getId(), TEST_USER_ID, "unknown-token"));

        var bootstrap = statService.getBootstrap(date, date, TEST_USER_ID, false);
        assertEquals(List.of(publicDefinition.getId()), bootstrap.definitions().stream()
                .map(StatDefinition::getId).toList());
        assertFalse(bootstrap.entries().containsKey(secretDefinition.getId()));
        assertEquals(List.of(publicDefinition.getId()), statService.getEntriesByDate(
                date, TEST_USER_ID, false).stream().map(entry -> entry.getStatDefinition().getId()).toList());

        String token = "valid-secret-token";
        String hash = java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(
                java.security.MessageDigest.getInstance("SHA-256")
                        .digest(token.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        secretStatsAccessRepository.save(new SecretStatsAccess(hash,
                userRepository.findUserById(TEST_USER_ID).orElseThrow(),
                LocalDateTime.now(java.time.ZoneOffset.UTC).plusMinutes(5)));
        assertTrue(secretStatsAccessService.hasAccess(TEST_USER_ID, token));
        assertDoesNotThrow(() -> secretStatsAccessService.requireDefinitionAccess(
                secretDefinition.getId(), TEST_USER_ID, token));
    }

    @Test
    void statEntry_rejectsUnconfiguredAndOutOfRangeCompanionInputs() {
        StatDefinition definition = statService.createDefinition(
                "Workout", "description", StatType.NUMBER, null, null,
                StatMorality.NEUTRAL, null, false, TaskRecurrenceFrequency.DAILY,
                null, null, null, List.of(StatType.RANGE), TEST_USER_ID);

        assertThrows(IllegalArgumentException.class, () -> statService.recordEntry(
                definition.getId(), LocalDate.now(), 35.0, StatEntryStatus.RECORDED,
                Map.of(StatType.RANGE, 11.0), TEST_USER_ID));
        assertThrows(IllegalArgumentException.class, () -> statService.recordEntry(
                definition.getId(), LocalDate.now(), 35.0, StatEntryStatus.RECORDED,
                Map.of(StatType.BOOLEAN, 1.0), TEST_USER_ID));
    }

    @Test
    void statDefinition_updatesCompanionInputTypesWithoutChangingItsPrimaryType() {
        StatDefinition definition = createNamedStatDefinition("Reading", StatType.NUMBER);

        StatDefinition updated = statService.updateDefinition(definition.getId(), "Reading", "description",
                StatMorality.NEUTRAL, null, List.of(StatType.BOOLEAN, StatType.RANGE), TEST_USER_ID);

        assertEquals(StatType.NUMBER, updated.getType());
        assertEquals(List.of(StatType.BOOLEAN, StatType.RANGE), updated.getAdditionalInputTypes());
    }

    @Test
    void nullValue_clearsExistingEntry() {
        StatDefinition statDefinition = createStatDefinition(StatType.NUMBER, null, null);
        LocalDate today = LocalDate.now();
        statService.recordEntry(statDefinition.getId(), today, 42.0, TEST_USER_ID);

        assertNull(statService.recordEntry(statDefinition.getId(), today, null, TEST_USER_ID));
        assertTrue(entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                statDefinition.getId(), TEST_USER_ID, today).isEmpty());
    }

    // --- RANGE ---

    @Test
    void rangeStat_acceptsValueWithinBounds() {
        StatDefinition statDefinition = createStatDefinition(StatType.RANGE, 1.0, 10.0);
        statService.recordEntry(statDefinition.getId(), LocalDate.now(), 6.0, TEST_USER_ID);
        StatEntry statEntry = entryRepository.findByStatDefinitionIdAndUserIdAndDate(statDefinition.getId(), TEST_USER_ID, LocalDate.now())
                .orElseThrow();
        assertEquals(6.0, statEntry.getValue());
    }

    @Test
    void rangeStat_acceptsBoundaryValues() {
        StatDefinition statDefinition = createStatDefinition(StatType.RANGE, 1.0, 10.0);
        statService.recordEntry(statDefinition.getId(), LocalDate.now(), 1.0, TEST_USER_ID);
        statService.recordEntry(statDefinition.getId(), LocalDate.now().plusDays(1), 10.0, TEST_USER_ID);

        StatEntry statEntryMin = entryRepository.findByStatDefinitionIdAndUserIdAndDate(statDefinition.getId(), TEST_USER_ID, LocalDate.now())
                .orElseThrow();
        StatEntry statEntryMax = entryRepository.findByStatDefinitionIdAndUserIdAndDate(statDefinition.getId(), TEST_USER_ID, LocalDate.now().plusDays(1))
                .orElseThrow();
        assertEquals(1.0, statEntryMin.getValue());
        assertEquals(10.0, statEntryMax.getValue());

    }

    @Test
    void rangeStat_rejectsValueAboveMax() {
        StatDefinition statDefinition = createStatDefinition(StatType.RANGE, 1.0, 10.0);
        assertThrows(IllegalArgumentException.class, () ->
                statService.recordEntry(statDefinition.getId(), LocalDate.now(), 11.0, TEST_USER_ID));
    }

    @Test
    void rangeStat_rejectsValueBelowMin() {
        StatDefinition statDefinition = createStatDefinition(StatType.RANGE, 1.0, 10.0);
        assertThrows(IllegalArgumentException.class, () ->
                statService.recordEntry(statDefinition.getId(), LocalDate.now(), 0.0, TEST_USER_ID));
    }

    // --- NUMBER ---

    @Test
    void numberStat_acceptsAnyDouble() {
        StatDefinition statDefinition = createStatDefinition(StatType.NUMBER, null, null);
        statService.recordEntry(statDefinition.getId(), LocalDate.now(), -999999.99, TEST_USER_ID);
        statService.recordEntry(statDefinition.getId(), LocalDate.now().plusDays(1), 999999.99, TEST_USER_ID);
    }

    // --- TIME ---

    @Test
    void timeStat_storesMinutesSinceMidnight() {
        StatDefinition statDefinition = createStatDefinition(StatType.TIME, null, null);
        statService.recordEntry(statDefinition.getId(), LocalDate.now(), 0.0, TEST_USER_ID);
        statService.recordEntry(statDefinition.getId(), LocalDate.now().plusDays(1), 23 * 60 + 59, TEST_USER_ID);

        assertEquals(1439.0, entryRepository
                .findByStatDefinitionIdAndUserIdAndDate(
                        statDefinition.getId(), TEST_USER_ID, LocalDate.now().plusDays(1))
                .orElseThrow()
                .getValue());
    }

    @Test
    void timeStat_rejectsValuesOutsideTheDay() {
        StatDefinition statDefinition = createStatDefinition(StatType.TIME, null, null);

        assertThrows(IllegalArgumentException.class, () ->
                statService.recordEntry(statDefinition.getId(), LocalDate.now(), -1.0, TEST_USER_ID));
        assertThrows(IllegalArgumentException.class, () ->
                statService.recordEntry(statDefinition.getId(), LocalDate.now(), 1440.0, TEST_USER_ID));
    }

    @Test
    void timeStatSupportsAnEarlierIsBetterThreshold() {
        StatDefinition statDefinition = statService.createDefinition(
                "Bedtime", null, StatType.TIME, null, null,
                StatMorality.GOOD, 180.0, TEST_USER_ID);

        assertEquals(StatMorality.GOOD, statDefinition.getMorality());
        assertEquals(180.0, statDefinition.getGoodThreshold());
    }

    @Test
    void sleepTimeSummaryTreatsTenPmAsEarlierThanFourAm() {
        User user = userRepository.findUserById(TEST_USER_ID).orElseThrow();
        provisioningService.createMissingSystemStatsFor(user);
        StatDefinition sleepTime = definitionRepository
                .findByUserIdAndSystemKey(TEST_USER_ID, SystemStatCatalog.SLEEP_TIME_SYSTEM_KEY)
                .orElseThrow();
        LocalDate today = LocalDate.now();
        statService.recordEntry(sleepTime.getId(), today.minusDays(1), 22 * 60.0, TEST_USER_ID);
        statService.recordEntry(sleepTime.getId(), today, 4 * 60.0, TEST_USER_ID);

        StatSummaryResponse summary = statService.getSummary(
                sleepTime.getId(), today.minusDays(1), today, TEST_USER_ID);

        assertEquals(60.0, summary.periodAverage(), 0.0001);
        assertEquals(4 * 60.0, summary.periodHighest(), 0.0001);
        assertEquals(22 * 60.0, summary.personalBest(), 0.0001);
        assertTrue(StatTimeScale.toLinearValue(sleepTime, 22 * 60.0)
                < StatTimeScale.toLinearValue(sleepTime, 4 * 60.0));
    }

    @Test
    void sleepDurationIsCalculatedOnWakeUpDateWhenBothTimesAreRecorded() {
        User user = userRepository.findUserById(TEST_USER_ID).orElseThrow();
        provisioningService.createMissingSystemStatsFor(user);
        StatDefinition sleepTime = definitionRepository
                .findByUserIdAndSystemKey(TEST_USER_ID, SystemStatCatalog.SLEEP_TIME_SYSTEM_KEY)
                .orElseThrow();
        StatDefinition wakeUpTime = definitionRepository
                .findByUserIdAndSystemKey(TEST_USER_ID, SystemStatCatalog.WAKE_UP_TIME_SYSTEM_KEY)
                .orElseThrow();
        StatDefinition sleepDuration = definitionRepository
                .findByUserIdAndSystemKey(TEST_USER_ID, SystemStatCatalog.SLEEP_HOURS_SYSTEM_KEY)
                .orElseThrow();
        LocalDate wakeUpDate = LocalDate.now();

        statService.recordEntry(sleepTime.getId(), wakeUpDate.minusDays(1), 22 * 60.0, TEST_USER_ID);
        assertTrue(entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                sleepDuration.getId(), TEST_USER_ID, wakeUpDate).isEmpty());

        statService.recordEntry(wakeUpTime.getId(), wakeUpDate, 6 * 60.0, TEST_USER_ID);

        assertEquals(8 * 60.0, entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                sleepDuration.getId(), TEST_USER_ID, wakeUpDate).orElseThrow().getValue());
    }

    @Test
    void sleepDurationIsCalculatedWhenWakeUpTimeIsRecordedFirst() {
        User user = userRepository.findUserById(TEST_USER_ID).orElseThrow();
        provisioningService.createMissingSystemStatsFor(user);
        StatDefinition sleepTime = definitionRepository
                .findByUserIdAndSystemKey(TEST_USER_ID, SystemStatCatalog.SLEEP_TIME_SYSTEM_KEY)
                .orElseThrow();
        StatDefinition wakeUpTime = definitionRepository
                .findByUserIdAndSystemKey(TEST_USER_ID, SystemStatCatalog.WAKE_UP_TIME_SYSTEM_KEY)
                .orElseThrow();
        StatDefinition sleepDuration = definitionRepository
                .findByUserIdAndSystemKey(TEST_USER_ID, SystemStatCatalog.SLEEP_HOURS_SYSTEM_KEY)
                .orElseThrow();
        LocalDate wakeUpDate = LocalDate.now();

        statService.recordEntry(wakeUpTime.getId(), wakeUpDate, 7 * 60.0, TEST_USER_ID);
        statService.recordEntry(sleepTime.getId(), wakeUpDate.minusDays(1), 23 * 60.0, TEST_USER_ID);

        assertEquals(8 * 60.0, entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                sleepDuration.getId(), TEST_USER_ID, wakeUpDate).orElseThrow().getValue());
    }

    @Test
    void sleepDurationIsRecalculatedWhenSleepTimeChanges() {
        User user = userRepository.findUserById(TEST_USER_ID).orElseThrow();
        provisioningService.createMissingSystemStatsFor(user);
        StatDefinition sleepTime = definitionRepository
                .findByUserIdAndSystemKey(TEST_USER_ID, SystemStatCatalog.SLEEP_TIME_SYSTEM_KEY)
                .orElseThrow();
        StatDefinition wakeUpTime = definitionRepository
                .findByUserIdAndSystemKey(TEST_USER_ID, SystemStatCatalog.WAKE_UP_TIME_SYSTEM_KEY)
                .orElseThrow();
        StatDefinition sleepDuration = definitionRepository
                .findByUserIdAndSystemKey(TEST_USER_ID, SystemStatCatalog.SLEEP_HOURS_SYSTEM_KEY)
                .orElseThrow();
        LocalDate wakeUpDate = LocalDate.now();

        statService.recordEntry(sleepTime.getId(), wakeUpDate.minusDays(1), 22 * 60.0, TEST_USER_ID);
        statService.recordEntry(wakeUpTime.getId(), wakeUpDate, 6 * 60.0, TEST_USER_ID);
        statService.recordEntry(sleepTime.getId(), wakeUpDate.minusDays(1), 21 * 60.0, TEST_USER_ID);

        assertEquals(9 * 60.0, entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                sleepDuration.getId(), TEST_USER_ID, wakeUpDate).orElseThrow().getValue());
    }

    @Test
    void sleepDurationIsRecalculatedWhenWakeUpTimeChanges() {
        User user = userRepository.findUserById(TEST_USER_ID).orElseThrow();
        provisioningService.createMissingSystemStatsFor(user);
        StatDefinition sleepTime = definitionRepository
                .findByUserIdAndSystemKey(TEST_USER_ID, SystemStatCatalog.SLEEP_TIME_SYSTEM_KEY)
                .orElseThrow();
        StatDefinition wakeUpTime = definitionRepository
                .findByUserIdAndSystemKey(TEST_USER_ID, SystemStatCatalog.WAKE_UP_TIME_SYSTEM_KEY)
                .orElseThrow();
        StatDefinition sleepDuration = definitionRepository
                .findByUserIdAndSystemKey(TEST_USER_ID, SystemStatCatalog.SLEEP_HOURS_SYSTEM_KEY)
                .orElseThrow();
        LocalDate wakeUpDate = LocalDate.now();

        statService.recordEntry(sleepTime.getId(), wakeUpDate.minusDays(1), 22 * 60.0, TEST_USER_ID);
        statService.recordEntry(wakeUpTime.getId(), wakeUpDate, 6 * 60.0, TEST_USER_ID);
        statService.recordEntry(wakeUpTime.getId(), wakeUpDate, 7 * 60.0, TEST_USER_ID);

        assertEquals(9 * 60.0, entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                sleepDuration.getId(), TEST_USER_ID, wakeUpDate).orElseThrow().getValue());
    }

    @Test
    void manuallyRecordedSleepDurationIsRecalculatedWhenBoundaryChanges() {
        User user = userRepository.findUserById(TEST_USER_ID).orElseThrow();
        provisioningService.createMissingSystemStatsFor(user);
        StatDefinition sleepTime = definitionRepository
                .findByUserIdAndSystemKey(TEST_USER_ID, SystemStatCatalog.SLEEP_TIME_SYSTEM_KEY)
                .orElseThrow();
        StatDefinition wakeUpTime = definitionRepository
                .findByUserIdAndSystemKey(TEST_USER_ID, SystemStatCatalog.WAKE_UP_TIME_SYSTEM_KEY)
                .orElseThrow();
        StatDefinition sleepDuration = definitionRepository
                .findByUserIdAndSystemKey(TEST_USER_ID, SystemStatCatalog.SLEEP_HOURS_SYSTEM_KEY)
                .orElseThrow();
        LocalDate wakeUpDate = LocalDate.now();

        statService.recordEntry(sleepDuration.getId(), wakeUpDate, 7 * 60.0, TEST_USER_ID);
        statService.recordEntry(sleepTime.getId(), wakeUpDate.minusDays(1), 22 * 60.0, TEST_USER_ID);
        statService.recordEntry(wakeUpTime.getId(), wakeUpDate, 6 * 60.0, TEST_USER_ID);

        assertEquals(8 * 60.0, entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                sleepDuration.getId(), TEST_USER_ID, wakeUpDate).orElseThrow().getValue());
    }

    // --- DURATION ---

    @Test
    void durationStat_acceptsWholeMinutesBeyondOneDay() {
        StatDefinition statDefinition = createStatDefinition(StatType.DURATION, null, null);
        statService.recordEntry(statDefinition.getId(), LocalDate.now(), 36 * 60 + 15, TEST_USER_ID);

        assertEquals(2175.0, entryRepository
                .findByStatDefinitionIdAndUserIdAndDate(
                        statDefinition.getId(), TEST_USER_ID, LocalDate.now())
                .orElseThrow()
                .getValue());
    }

    @Test
    void durationStat_rejectsNegativeOrFractionalMinutes() {
        StatDefinition statDefinition = createStatDefinition(StatType.DURATION, null, null);

        assertThrows(IllegalArgumentException.class, () ->
                statService.recordEntry(statDefinition.getId(), LocalDate.now(), -1.0, TEST_USER_ID));
        assertThrows(IllegalArgumentException.class, () ->
                statService.recordEntry(statDefinition.getId(), LocalDate.now().plusDays(1), 1.5, TEST_USER_ID));
    }

    @Test
    void durationSummaryUsesMinutesForAverageTotalAndHighest() {
        StatDefinition statDefinition = createStatDefinition(StatType.DURATION, null, null);
        LocalDate today = LocalDate.now();
        statService.recordEntry(statDefinition.getId(), today.minusDays(1), 60.0, TEST_USER_ID);
        statService.recordEntry(statDefinition.getId(), today, 90.0, TEST_USER_ID);

        StatSummaryResponse summary = statService.getSummary(
                statDefinition.getId(), today.minusDays(1), today, TEST_USER_ID);

        assertEquals(75.0, summary.periodAverage(), 0.0001);
        assertEquals(150.0, summary.periodTotal(), 0.0001);
        assertEquals(90.0, summary.periodHighest(), 0.0001);
    }

    @Test
    void summaryIncludesAllTimePersonalBestAndLongestBooleanStreak() {
        LocalDate today = LocalDate.now();
        StatDefinition number = createNamedStatDefinition("Lifetime amount", StatType.NUMBER);
        statService.recordEntry(number.getId(), today.minusDays(40), 12.0, TEST_USER_ID);
        statService.recordEntry(number.getId(), today, 8.0, TEST_USER_ID);

        StatSummaryResponse numberSummary = statService.getSummary(number.getId(), today, today, TEST_USER_ID);
        assertEquals(8.0, numberSummary.periodHighest(), 0.0001);
        assertEquals(12.0, numberSummary.personalBest(), 0.0001);

        StatDefinition avoidDuration = statService.createDefinition(
                "Less screen time", "description", StatType.DURATION, null, null,
                StatMorality.BAD, 60.0, TEST_USER_ID);
        statService.recordEntry(avoidDuration.getId(), today.minusDays(40), 25.0, TEST_USER_ID);
        statService.recordEntry(avoidDuration.getId(), today, 35.0, TEST_USER_ID);
        StatSummaryResponse durationSummary = statService.getSummary(
                avoidDuration.getId(), today, today, TEST_USER_ID);
        assertEquals(25.0, durationSummary.personalBest(), 0.0001);

        StatDefinition booleanStat = createNamedStatDefinition("Lifetime streak", StatType.BOOLEAN);
        LocalDate firstRecordDate = today.minusDays(40);
        statService.recordEntry(booleanStat.getId(), firstRecordDate, 1.0, TEST_USER_ID);
        statService.recordEntry(booleanStat.getId(), firstRecordDate.plusDays(1), 1.0, TEST_USER_ID);
        statService.recordEntry(booleanStat.getId(), firstRecordDate.plusDays(2), 1.0, TEST_USER_ID);

        StatSummaryResponse booleanSummary = statService.getSummary(
                booleanStat.getId(), today, today, TEST_USER_ID);
        assertEquals(0, booleanSummary.longestBooleanStreak());
        assertEquals(3, booleanSummary.allTimeLongestBooleanStreak());
    }

    @Test
    void meditatedStatAllowsManualEntries_butMeditationMinutesRemainAutomatic() {
        User user = userRepository.findUserById(TEST_USER_ID).orElseThrow();
        provisioningService.createMissingSystemStatsFor(user);

        StatDefinition meditatedDefinition = definitionRepository
                .findByUserIdAndSystemKey(TEST_USER_ID, SystemStatCatalog.MEDITATED_SYSTEM_KEY)
                .orElseThrow();
        StatDefinition meditationMinutesDefinition = definitionRepository
                .findByUserIdAndSystemKey(TEST_USER_ID, SystemStatCatalog.MEDITATION_MINUTES_SYSTEM_KEY)
                .orElseThrow();

        StatEntry meditatedEntry = assertDoesNotThrow(() ->
                statService.recordEntry(meditatedDefinition.getId(), LocalDate.now(), 1.0, TEST_USER_ID));
        assertEquals(1.0, meditatedEntry.getValue());
        assertThrows(IllegalArgumentException.class, () ->
                statService.recordEntry(meditationMinutesDefinition.getId(), LocalDate.now(), 1.0, TEST_USER_ID));
    }

    @Test
    void definitionDefaultsToNeutralWithoutThreshold() {
        StatDefinition statDefinition = createStatDefinition(StatType.NUMBER, null, null);

        assertNull(statDefinition.getMorality());
        assertNull(statDefinition.getGoodThreshold());
    }

    @Test
    void goodBooleanDefinitionStoresMoralityWithoutThreshold() {
        StatDefinition statDefinition = statService.createDefinition(
                "Good habit", null, StatType.BOOLEAN, null, null,
                StatMorality.GOOD, null, TEST_USER_ID);

        assertEquals(StatMorality.GOOD, statDefinition.getMorality());
        assertNull(statDefinition.getGoodThreshold());
    }

    @Test
    void badBooleanDefinitionRejectsThreshold() {
        assertThrows(IllegalArgumentException.class, () -> statService.createDefinition(
                "Bad habit", null, StatType.BOOLEAN, null, null,
                StatMorality.BAD, 1.0, TEST_USER_ID));
    }

    @Test
    void nonNeutralNumericDefinitionRequiresThreshold() {
        assertThrows(IllegalArgumentException.class, () -> statService.createDefinition(
                "Exercise", null, StatType.NUMBER, null, null,
                StatMorality.GOOD, null, TEST_USER_ID));
    }

    @Test
    void rangeDefinitionRequiresThresholdInsideRange() {
        assertThrows(IllegalArgumentException.class, () -> statService.createDefinition(
                "Pain", null, StatType.RANGE, 1.0, 10.0,
                StatMorality.BAD, 11.0, TEST_USER_ID));

        StatDefinition statDefinition = statService.createDefinition(
                "Pain", null, StatType.RANGE, 1.0, 10.0,
                StatMorality.BAD, 4.0, TEST_USER_ID);
        assertEquals(StatMorality.BAD, statDefinition.getMorality());
        assertEquals(4.0, statDefinition.getGoodThreshold());
    }

    @Test
    void definitionCanUpdateMoralityAndThreshold() {
        StatDefinition statDefinition = createNamedStatDefinition("Quiet time", StatType.NUMBER);

        StatDefinition updated = statService.updateDefinition(
                statDefinition.getId(), "Quiet time", "Less noise is better",
                StatMorality.BAD, 30.0, TEST_USER_ID);

        assertEquals(StatMorality.BAD, updated.getMorality());
        assertEquals(30.0, updated.getGoodThreshold());
        assertEquals("Less noise is better", updated.getDescription());
    }

    @Test
    void amountUnitsAreSavedTrimmedAndCanBeChanged() {
        StatDefinition definition = statService.createDefinition(
                "Water", null, StatType.BOOLEAN, null, null, StatMorality.NEUTRAL, null,
                false, org.osama.task.recurrence.TaskRecurrenceFrequency.DAILY, List.of(), null,
                null, List.of(StatType.NUMBER), " ml ", TEST_USER_ID);

        assertEquals("ml", definition.getUnit());

        StatDefinition updated = statService.updateDefinition(
                definition.getId(), "Water", null, StatMorality.NEUTRAL, null,
                List.of(StatType.NUMBER), "cups", TEST_USER_ID);
        assertEquals("cups", updated.getUnit());
    }

    @Test
    void unitsRequireAnAmountInputAndHaveALengthLimit() {
        assertThrows(IllegalArgumentException.class, () -> statService.createDefinition(
                "Habit", null, StatType.BOOLEAN, null, null, StatMorality.NEUTRAL, null,
                false, org.osama.task.recurrence.TaskRecurrenceFrequency.DAILY, List.of(), null,
                null, List.of(), "times", TEST_USER_ID));
        assertThrows(IllegalArgumentException.class, () -> statService.createDefinition(
                "Amount", null, StatType.NUMBER, null, null, StatMorality.NEUTRAL, null,
                false, org.osama.task.recurrence.TaskRecurrenceFrequency.DAILY, List.of(), null,
                null, List.of(), "x".repeat(33), TEST_USER_ID));
    }

    @Test
    void definitionUpdateAllowsKeepingItsOwnName() {
        StatDefinition statDefinition = createNamedStatDefinition("Keep this name", StatType.BOOLEAN);

        StatDefinition updated = statService.updateDefinition(
                statDefinition.getId(), "Keep this name", null,
                StatMorality.GOOD, null, TEST_USER_ID);

        assertEquals(StatMorality.GOOD, updated.getMorality());
    }

    @Test
    void definitionsCanBeCreatedAndMovedBetweenTopLevelParents() {
        StatDefinition firstParent = createNamedStatDefinition("Exercise", StatType.BOOLEAN);
        StatDefinition secondParent = createNamedStatDefinition("Wellbeing", StatType.BOOLEAN);
        StatDefinition child = statService.createDefinition(
                "Walking", null, StatType.NUMBER, null, null, StatMorality.NEUTRAL, null,
                false, TaskRecurrenceFrequency.DAILY, List.of(), null, null,
                List.of(), null, firstParent.getId(), TEST_USER_ID);

        assertEquals(firstParent.getId(), child.getParentDefinitionId());

        StatDefinition moved = statService.updateDefinition(
                child.getId(), child.getName(), null, StatMorality.NEUTRAL, null,
                null, null, secondParent.getId(), true, TEST_USER_ID);
        assertEquals(secondParent.getId(), moved.getParentDefinitionId());

        StatDefinition detached = statService.updateDefinition(
                child.getId(), child.getName(), null, StatMorality.NEUTRAL, null,
                null, null, null, true, TEST_USER_ID);
        assertNull(detached.getParentDefinitionId());
    }

    @Test
    void subStatisticsCannotBeNestedOrMoveTheirParentUnderAnotherStatistic() {
        StatDefinition parent = createNamedStatDefinition("Exercise", StatType.BOOLEAN);
        StatDefinition otherParent = createNamedStatDefinition("Wellbeing", StatType.BOOLEAN);
        StatDefinition child = statService.createDefinition(
                "Walking", null, StatType.NUMBER, null, null, StatMorality.NEUTRAL, null,
                false, TaskRecurrenceFrequency.DAILY, List.of(), null, null,
                List.of(), null, parent.getId(), TEST_USER_ID);

        assertThrows(IllegalArgumentException.class, () -> statService.createDefinition(
                "Steps", null, StatType.NUMBER, null, null, StatMorality.NEUTRAL, null,
                false, TaskRecurrenceFrequency.DAILY, List.of(), null, null,
                List.of(), null, child.getId(), TEST_USER_ID));
        assertThrows(IllegalArgumentException.class, () -> statService.updateDefinition(
                parent.getId(), parent.getName(), null, StatMorality.NEUTRAL, null,
                null, null, otherParent.getId(), true, TEST_USER_ID));
    }

    @Test
    void deletingAParentKeepsItsSubStatisticsAndTheirEntries() {
        StatDefinition parent = createNamedStatDefinition("Exercise", StatType.BOOLEAN);
        StatDefinition child = statService.createDefinition(
                "Walking", null, StatType.NUMBER, null, null, StatMorality.NEUTRAL, null,
                false, TaskRecurrenceFrequency.DAILY, List.of(), null, null,
                List.of(), null, parent.getId(), TEST_USER_ID);
        LocalDate date = LocalDate.now();
        statService.recordEntry(child.getId(), date, 4500, TEST_USER_ID);

        statService.deleteDefinition(parent.getId(), TEST_USER_ID);

        StatDefinition retainedChild = definitionRepository.findByIdAndUserId(child.getId(), TEST_USER_ID)
                .orElseThrow();
        assertNull(retainedChild.getParentDefinitionId());
        assertEquals(4500.0, entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                child.getId(), TEST_USER_ID, date).orElseThrow().getValue());
    }

    @Test
    void renamingStatRenamesItsLinkedRecurringTaskAndOccurrences() {
        StatDefinition definition = createNamedStatDefinition("Drink water", StatType.BOOLEAN);
        StatDefinition linked = statService.createRecurringTask(definition.getId(), TEST_USER_ID);
        String seriesId = linked.getRecurringTaskSeriesId();

        StatDefinition updated = statService.updateDefinition(
                definition.getId(), "Hydration", null,
                StatMorality.NEUTRAL, null, TEST_USER_ID);

        assertEquals("Hydration", taskSeriesRepository.findById(seriesId).orElseThrow().getName());
        assertTrue(taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(seriesId).stream()
                .allMatch(task -> "Hydration".equals(task.getName())));
        assertEquals(List.of("Hydration"), updated.getFocusTaskNames());
    }

    @Test
    void definitionUpdateRejectsDuplicateStatName() {
        createNamedStatDefinition("Already used", StatType.BOOLEAN);
        StatDefinition other = createNamedStatDefinition("Other", StatType.BOOLEAN);

        assertThrows(IllegalArgumentException.class, () -> statService.updateDefinition(
                other.getId(), "Already used", null,
                StatMorality.BAD, null, TEST_USER_ID));
    }

    @Test
    void definitionCreationRejectsDuplicateStatNameIgnoringCaseAndWhitespace() {
        createNamedStatDefinition("Already used", StatType.BOOLEAN);

        assertThrows(IllegalArgumentException.class, () -> statService.createDefinition(
                "  ALREADY USED  ", null, StatType.BOOLEAN, null, null,
                StatMorality.NEUTRAL, null, TEST_USER_ID));
    }

    // --- Upsert behaviour ---

    @Test
    void recordEntry_updatesExistingEntryForSameDay() {
        StatDefinition statDefinition = createStatDefinition(StatType.NUMBER, null, null);
        statService.recordEntry(statDefinition.getId(), LocalDate.now(), 1.0, TEST_USER_ID);
        statService.recordEntry(statDefinition.getId(), LocalDate.now(), 2.0, TEST_USER_ID);

        var entries = entryRepository.findAllByUserIdAndDate(TEST_USER_ID, LocalDate.now());
        assertEquals(1, entries.size());
        assertEquals(2.0, entries.get(0).getValue());
    }

    @Test
    void recordEntry_createsSeparateEntriesForDifferentDays() {
        StatDefinition statDefinition = createStatDefinition(StatType.NUMBER, null, null);
        statService.recordEntry(statDefinition.getId(), LocalDate.now(), 1.0, TEST_USER_ID);
        statService.recordEntry(statDefinition.getId(), LocalDate.now().minusDays(1), 2.0, TEST_USER_ID);

        var today = entryRepository.findByStatDefinitionIdAndUserIdAndDate(statDefinition.getId(), TEST_USER_ID, LocalDate.now()).orElseThrow();
        var yesterday = entryRepository.findByStatDefinitionIdAndUserIdAndDate(statDefinition.getId(), TEST_USER_ID, LocalDate.now().minusDays(1)).orElseThrow();
        assertEquals(1.0, today.getValue());
        assertEquals(2.0, yesterday.getValue());
    }

    // --- Definition validation ---

    @Test
    void createRangeDefinition_rejectsNullMin() {
        assertThrows(IllegalArgumentException.class, () ->
                createStatDefinition(StatType.RANGE, null, 10.0));
    }

    @Test
    void createRangeDefinition_rejectsMinGreaterThanMax() {
        assertThrows(IllegalArgumentException.class, () ->
                createStatDefinition(StatType.RANGE, 10.0, 1.0));
    }

    // --- Value round-trip ---

    @Test
    void recordedValueIsReturnedCorrectly() {
        StatDefinition statDefinition = createStatDefinition(StatType.NUMBER, null, null);
        statService.recordEntry(statDefinition.getId(), LocalDate.now(), 42.5, TEST_USER_ID);

        var entries = statService.getEntries(statDefinition.getId(), LocalDate.now(), LocalDate.now(), TEST_USER_ID);
        assertEquals(1, entries.size());
        assertEquals(42.5, entries.get(0).getValue());
    }

    // --- Timeframe summaries ---

    @Test
    void numericSummaryUsesRequestedPeriodForAverageAndTotal() {
        StatDefinition statDefinition = createStatDefinition(StatType.NUMBER, null, null);
        LocalDate today = LocalDate.now();
        statService.recordEntry(statDefinition.getId(), today.minusDays(2), 1.0, TEST_USER_ID);
        statService.recordEntry(statDefinition.getId(), today.minusDays(1), 2.0, TEST_USER_ID);
        statService.recordEntry(statDefinition.getId(), today, 10.0, TEST_USER_ID);

        StatSummaryResponse summary = statService.getSummary(
                statDefinition.getId(), today.minusDays(1), today, TEST_USER_ID);

        assertEquals(2, summary.checkInStreak());
        assertNull(summary.periodYesCount());
        assertEquals(6.0, summary.periodAverage(), 0.0001);
        assertEquals(12.0, summary.periodTotal(), 0.0001);
        assertEquals(10.0, summary.periodHighest(), 0.0001);
    }

    @Test
    void unloggedDaysAsZeroPreferenceIsScopedToEachNumericStat() {
        StatDefinition statDefinition = createStatDefinition(StatType.NUMBER, null, null);
        StatDefinition otherStat = createNamedStatDefinition("Logged days only", StatType.NUMBER);
        LocalDate today = LocalDate.now();
        statService.recordEntry(statDefinition.getId(), today.minusDays(2), 2.0, TEST_USER_ID);
        statService.recordEntry(statDefinition.getId(), today, 4.0, TEST_USER_ID);
        statService.recordEntry(otherStat.getId(), today.minusDays(2), 2.0, TEST_USER_ID);
        statService.recordEntry(otherStat.getId(), today, 4.0, TEST_USER_ID);

        StatSummaryResponse loggedDaysOnly = statService.getSummary(
                statDefinition.getId(), today.minusDays(2), today, TEST_USER_ID);
        assertEquals(3.0, loggedDaysOnly.periodAverage(), 0.0001);

        statDefinition.setIncludeUnloggedDaysAsZero(true);
        definitionRepository.save(statDefinition);

        StatSummaryResponse includingUnloggedDays = statService.getSummary(
                statDefinition.getId(), today.minusDays(2), today, TEST_USER_ID);
        StatSummaryResponse otherStatLoggedDaysOnly = statService.getSummary(
                otherStat.getId(), today.minusDays(2), today, TEST_USER_ID);

        assertEquals(2.0, includingUnloggedDays.periodAverage(), 0.0001);
        assertEquals(6.0, includingUnloggedDays.periodTotal(), 0.0001);
        assertEquals(3.0, otherStatLoggedDaysOnly.periodAverage(), 0.0001);
    }

    @Test
    void unloggedZeroAverageStartsOnFirstLoggedDayEvenWhenPeriodStartsEarlier() {
        StatDefinition number = createNamedStatDefinition("First logged number", StatType.NUMBER);
        StatDefinition duration = createNamedStatDefinition("First logged duration", StatType.DURATION);
        LocalDate today = LocalDate.now();
        statService.recordEntry(number.getId(), today.minusDays(2), 6.0, TEST_USER_ID);
        statService.recordEntry(duration.getId(), today.minusDays(2), 90.0, TEST_USER_ID);

        number.setIncludeUnloggedDaysAsZero(true);
        duration.setIncludeUnloggedDaysAsZero(true);
        definitionRepository.saveAll(List.of(number, duration));

        StatSummaryResponse numberSummary = statService.getSummary(
                number.getId(), today.minusDays(6), today, TEST_USER_ID);
        assertEquals(2.0, numberSummary.periodAverage(), 0.0001);
        assertEquals(today.minusDays(2), numberSummary.averageStartDate());

        StatSummaryResponse durationSummary = statService.getSummary(
                duration.getId(), today.minusDays(6), today, TEST_USER_ID);
        assertEquals(30.0, durationSummary.periodAverage(), 0.0001);
        assertEquals(today.minusDays(2), durationSummary.averageStartDate());

        StatBootstrapResponse bootstrap = statService.getBootstrap(today.minusDays(6), today, TEST_USER_ID);
        assertEquals(2.0, bootstrap.summaries().get(number.getId()).periodAverage(), 0.0001);
        assertEquals(today.minusDays(2), bootstrap.summaries().get(number.getId()).averageStartDate());
    }

    @Test
    void unloggedZeroAverageUsesFirstLogOutsidePeriodAndIgnoresPeriodsBeforeIt() {
        StatDefinition statDefinition = createStatDefinition(StatType.NUMBER, null, null);
        LocalDate today = LocalDate.now();
        statService.recordEntry(statDefinition.getId(), today.minusDays(5), 8.0, TEST_USER_ID);

        statDefinition.setIncludeUnloggedDaysAsZero(true);
        definitionRepository.save(statDefinition);

        StatSummaryResponse beforeFirstLog = statService.getSummary(
                statDefinition.getId(), today.minusDays(10), today.minusDays(6), TEST_USER_ID);
        assertNull(beforeFirstLog.periodAverage());
        assertNull(beforeFirstLog.averageStartDate());

        StatSummaryResponse afterFirstLog = statService.getSummary(
                statDefinition.getId(), today.minusDays(2), today, TEST_USER_ID);
        assertEquals(0.0, afterFirstLog.periodAverage(), 0.0001);
        assertEquals(today.minusDays(2), afterFirstLog.averageStartDate());
    }

    @Test
    void summarySendsTheFirstEligibleDayEvenWhenTheStatAveragesOnlyLoggedDays() {
        StatDefinition statDefinition = createStatDefinition(StatType.NUMBER, null, null);
        LocalDate today = LocalDate.now();
        statService.recordEntry(statDefinition.getId(), today.minusDays(5), 8.0, TEST_USER_ID);
        statService.recordEntry(statDefinition.getId(), today, 4.0, TEST_USER_ID);

        StatSummaryResponse summary = statService.getSummary(
                statDefinition.getId(), today.minusDays(9), today, TEST_USER_ID);

        assertEquals(6.0, summary.periodAverage(), 0.0001);
        assertEquals(today.minusDays(5), summary.averageStartDate());
    }

    @Test
    void sleepDurationSummaryNeverCountsUnloggedDaysAsZero() {
        User user = userRepository.findUserById(TEST_USER_ID).orElseThrow();
        provisioningService.createMissingSystemStatsFor(user);
        StatDefinition sleep = definitionRepository
                .findByUserIdAndSystemKey(TEST_USER_ID, SystemStatCatalog.SLEEP_HOURS_SYSTEM_KEY)
                .orElseThrow();
        LocalDate today = LocalDate.now();
        statService.recordEntry(sleep.getId(), today.minusDays(2), 480.0, TEST_USER_ID);
        statService.recordEntry(sleep.getId(), today, 360.0, TEST_USER_ID);

        sleep.setIncludeUnloggedDaysAsZero(true);
        definitionRepository.save(sleep);

        StatSummaryResponse summary = statService.getSummary(
                sleep.getId(), today.minusDays(2), today, TEST_USER_ID);

        assertEquals(420.0, summary.periodAverage(), 0.0001);
        assertEquals(840.0, summary.periodTotal(), 0.0001);
    }

    @Test
    void durationSummaryCanIncludeUnloggedDaysAsZeroWhenPreferenceIsEnabled() {
        StatDefinition duration = createStatDefinition(StatType.DURATION, null, null);
        LocalDate today = LocalDate.now();
        statService.recordEntry(duration.getId(), today.minusDays(2), 60.0, TEST_USER_ID);
        statService.recordEntry(duration.getId(), today, 90.0, TEST_USER_ID);

        duration.setIncludeUnloggedDaysAsZero(true);
        definitionRepository.save(duration);

        StatSummaryResponse summary = statService.getSummary(
                duration.getId(), today.minusDays(2), today, TEST_USER_ID);

        assertEquals(50.0, summary.periodAverage(), 0.0001);
        assertEquals(150.0, summary.periodTotal(), 0.0001);
    }

    @Test
    void booleanSummaryCountsAndBoundsStreaksToRequestedPeriod() {
        StatDefinition statDefinition = createStatDefinition(StatType.BOOLEAN, null, null);
        LocalDate today = LocalDate.now();
        statService.recordEntry(statDefinition.getId(), today.minusDays(2), 1.0, TEST_USER_ID);
        statService.recordEntry(statDefinition.getId(), today.minusDays(1), 0.0, TEST_USER_ID);
        statService.recordEntry(statDefinition.getId(), today, 1.0, TEST_USER_ID);

        StatSummaryResponse summary = statService.getSummary(
                statDefinition.getId(), today.minusDays(1), today, TEST_USER_ID);

        assertEquals(2, summary.checkInStreak());
        assertEquals(1, summary.periodYesCount());
        assertEquals(1, summary.booleanStreak());
        assertEquals(1, summary.longestBooleanStreak());
        assertNull(summary.periodAverage());
        assertNull(summary.periodTotal());
    }

    @Test
    void booleanSummaryReportsLongestYesStreakWithinRequestedPeriod() {
        StatDefinition statDefinition = createStatDefinition(StatType.BOOLEAN, null, null);
        LocalDate today = LocalDate.now();
        statService.recordEntry(statDefinition.getId(), today.minusDays(5), 1.0, TEST_USER_ID);
        statService.recordEntry(statDefinition.getId(), today.minusDays(4), 1.0, TEST_USER_ID);
        statService.recordEntry(statDefinition.getId(), today.minusDays(3), 0.0, TEST_USER_ID);
        statService.recordEntry(statDefinition.getId(), today.minusDays(2), 1.0, TEST_USER_ID);
        statService.recordEntry(statDefinition.getId(), today.minusDays(1), 1.0, TEST_USER_ID);
        statService.recordEntry(statDefinition.getId(), today, 1.0, TEST_USER_ID);

        StatSummaryResponse summary = statService.getSummary(
                statDefinition.getId(), today.minusDays(5), today, TEST_USER_ID);

        assertEquals(5, summary.periodYesCount());
        assertEquals(3, summary.booleanStreak());
        assertEquals(3, summary.longestBooleanStreak());
    }

    @Test
    void bootstrapLoadsAllDailyStatsEntriesAndSummariesInTheRequestedWindow() {
        StatDefinition number = createNamedStatDefinition("Steps", StatType.NUMBER);
        StatDefinition habit = createNamedStatDefinition("Read", StatType.BOOLEAN);
        LocalDate today = LocalDate.now();
        LocalDate from = today.minusDays(29);

        statService.recordEntry(number.getId(), today.minusDays(1), 8000.0, TEST_USER_ID);
        statService.recordEntry(habit.getId(), today, 1.0, TEST_USER_ID);
        statService.recordEntry(number.getId(), from.minusDays(1), 9999.0, TEST_USER_ID);

        StatBootstrapResponse bootstrap = statService.getBootstrap(from, today, TEST_USER_ID);

        assertEquals(List.of(number.getId(), habit.getId()),
                bootstrap.definitions().stream().map(StatDefinition::getId).toList());
        assertEquals(1, bootstrap.entries().get(number.getId()).size());
        assertEquals(1, bootstrap.entries().get(habit.getId()).size());
        assertEquals(8000.0, bootstrap.entries().get(number.getId()).get(0).getValue());
        assertEquals(8000.0, bootstrap.summaries().get(number.getId()).periodTotal(), 0.0001);
        assertEquals(1, bootstrap.summaries().get(habit.getId()).periodYesCount());
    }

    @Test
    void definitionsCanBeReorderedAndOrderIsReturnedPersistently() {
        StatDefinition first = createNamedStatDefinition("First", StatType.NUMBER);
        StatDefinition second = createNamedStatDefinition("Second", StatType.BOOLEAN);
        StatDefinition third = createNamedStatDefinition("Third", StatType.RANGE, 1.0, 10.0);

        statService.reorderDefinitions(List.of(third.getId(), first.getId(), second.getId()), TEST_USER_ID);

        assertEquals(List.of(third.getId(), first.getId(), second.getId()),
                statService.getDefinitions(TEST_USER_ID).stream().map(StatDefinition::getId).toList());
        assertEquals(0, definitionRepository.findById(third.getId()).orElseThrow().getDisplayOrder());
        assertEquals(1, definitionRepository.findById(first.getId()).orElseThrow().getDisplayOrder());
        assertEquals(2, definitionRepository.findById(second.getId()).orElseThrow().getDisplayOrder());
    }
    @Test
    void booleanStatAndDailyTaskStaySynchronizedInBothDirections() {
        StatDefinition definition = createNamedStatDefinition("Drink water", StatType.BOOLEAN);
        StatDefinition linkedDefinition = statService.createRecurringTask(definition.getId(), TEST_USER_ID);
        LocalDate today = LocalDate.now();
        Task todayTask = taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(
                        linkedDefinition.getRecurringTaskSeriesId()).stream()
                .filter(task -> today.equals(task.getSeriesOccurrenceAt().toLocalDate()))
                .findFirst()
                .orElseThrow();

        statService.recordEntry(definition.getId(), today, 1.0, TEST_USER_ID);
        assertTrue(taskRepository.findTaskByTaskId(todayTask.getTaskId()).orElseThrow().isCompleted());

        statService.recordEntry(definition.getId(), today, null, TEST_USER_ID);
        assertFalse(taskRepository.findTaskByTaskId(todayTask.getTaskId()).orElseThrow().isCompleted());
        assertTrue(entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                definition.getId(), TEST_USER_ID, today).isEmpty());

        UpdateTaskRequest completeTask = new UpdateTaskRequest();
        completeTask.setCompleted(true);
        taskService.updateTask(todayTask.getTaskId(), completeTask, TEST_USER_ID);
        assertEquals(1.0, entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                definition.getId(), TEST_USER_ID, today).orElseThrow().getValue());

        UpdateTaskRequest reopenTask = new UpdateTaskRequest();
        reopenTask.setCompleted(false);
        taskService.updateTask(todayTask.getTaskId(), reopenTask, TEST_USER_ID);
        assertTrue(entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                definition.getId(), TEST_USER_ID, today).isEmpty());

        statService.recordEntry(definition.getId(), today, null,
                StatEntryStatus.NOT_PLANNED, TEST_USER_ID);
        assertTrue(taskRepository.findTaskByTaskId(todayTask.getTaskId()).isEmpty());
        assertEquals(StatEntryStatus.NOT_PLANNED, entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                definition.getId(), TEST_USER_ID, today).orElseThrow().getStatus());

        Task tomorrowTask = taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(
                        linkedDefinition.getRecurringTaskSeriesId()).stream()
                .filter(task -> today.plusDays(1).equals(task.getSeriesOccurrenceAt().toLocalDate()))
                .findFirst().orElseThrow();
        statService.recordEntry(definition.getId(), today.plusDays(1), 0.0, TEST_USER_ID);
        assertTrue(taskRepository.findTaskByTaskId(tomorrowTask.getTaskId()).isEmpty());
        assertEquals(0.0, entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                definition.getId(), TEST_USER_ID, today.plusDays(1)).orElseThrow().getValue());
    }

    @Test
    void noRecordedBeforeCreatingARecurringTaskDoesNotMaterializeThatDay() {
        StatDefinition definition = createNamedStatDefinition("Already declined", StatType.BOOLEAN);
        LocalDate today = LocalDate.now();
        statService.recordEntry(definition.getId(), today, 0.0, TEST_USER_ID);

        StatDefinition linked = statService.createRecurringTask(definition.getId(), TEST_USER_ID);

        assertTrue(taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(
                        linked.getRecurringTaskSeriesId()).stream()
                .noneMatch(task -> today.equals(task.getSeriesOccurrenceAt().toLocalDate())));
        assertTrue(taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(
                        linked.getRecurringTaskSeriesId()).stream()
                .anyMatch(task -> today.plusDays(1).equals(task.getSeriesOccurrenceAt().toLocalDate())));
    }

    @Test
    void booleanStatAndOneTimeLinkedTaskStaySynchronizedInBothDirections() {
        StatDefinition definition = createNamedStatDefinition("One-time habit", StatType.BOOLEAN);
        Task task = statService.startFocusTask(
                definition.getId(), "One-time habit", 3, "UTC", TEST_USER_ID);
        LocalDate taskDate = task.getScheduledPerformDateTime().toLocalDate();

        assertNull(task.getTaskSeriesId());

        statService.recordEntry(definition.getId(), taskDate, 1.0, TEST_USER_ID);
        assertTrue(taskRepository.findTaskByTaskId(task.getTaskId()).orElseThrow().isCompleted());

        statService.recordEntry(definition.getId(), taskDate, null, TEST_USER_ID);
        assertTrue(entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                definition.getId(), TEST_USER_ID, taskDate).isEmpty());
        assertFalse(taskRepository.findTaskByTaskId(task.getTaskId()).orElseThrow().isCompleted());

        UpdateTaskRequest completeTask = new UpdateTaskRequest();
        completeTask.setCompleted(true);
        Task updatedTask = taskService.updateTask(task.getTaskId(), completeTask, TEST_USER_ID).orElseThrow();
        assertTrue(updatedTask.isStatLinked());
        assertEquals(1.0, entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                definition.getId(), TEST_USER_ID, taskDate).orElseThrow().getValue());

        UpdateTaskRequest reopenTask = new UpdateTaskRequest();
        reopenTask.setCompleted(false);
        taskService.updateTask(task.getTaskId(), reopenTask, TEST_USER_ID);
        assertTrue(entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                definition.getId(), TEST_USER_ID, taskDate).isEmpty());

        LocalDate movedDate = taskDate.plusDays(2);
        UpdateTaskRequest moveTask = new UpdateTaskRequest();
        moveTask.setName("Renamed one-time habit");
        moveTask.setScheduledPerformDateTime(movedDate.atTime(11, 0).toString());
        Task movedTask = taskService.updateTask(task.getTaskId(), moveTask, TEST_USER_ID).orElseThrow();
        assertTrue(movedTask.isStatLinked());
        assertTrue(entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                definition.getId(), TEST_USER_ID, taskDate).isEmpty());
        assertTrue(entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                definition.getId(), TEST_USER_ID, movedDate).isEmpty());

        statService.recordEntry(definition.getId(), movedDate, 1.0, TEST_USER_ID);
        assertTrue(taskRepository.findTaskByTaskId(task.getTaskId()).orElseThrow().isCompleted());

        statService.recordEntry(definition.getId(), movedDate, 0.0, TEST_USER_ID);
        assertTrue(taskRepository.findTaskByTaskId(task.getTaskId()).isEmpty());

        Task unrelatedTask = createTask("Unrelated task");
        Task ordinaryUpdatedTask = taskService.updateTask(
                unrelatedTask.getTaskId(), completeTask, TEST_USER_ID).orElseThrow();
        assertFalse(ordinaryUpdatedTask.isStatLinked());
    }

    @Test
    void movingLinkedOccurrenceMovesItsStatEntryToTheNewScheduledDay() {
        StatDefinition definition = createNamedStatDefinition("Moveable habit", StatType.BOOLEAN);
        StatDefinition linkedDefinition = statService.createRecurringTask(definition.getId(), TEST_USER_ID);
        Task occurrence = taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(
                        linkedDefinition.getRecurringTaskSeriesId()).stream()
                .filter(task -> task.getSeriesOccurrenceAt().toLocalDate().isAfter(LocalDate.now()))
                .findFirst()
                .orElseThrow();
        LocalDate originalDate = occurrence.getScheduledPerformDateTime().toLocalDate();
        LocalDate movedDate = originalDate.plusDays(100);

        statService.recordEntry(definition.getId(), originalDate, 1.0, TEST_USER_ID);

        UpdateTaskRequest move = new UpdateTaskRequest();
        move.setScheduledPerformDateTime(movedDate.atTime(10, 0).toString());
        taskService.updateTask(occurrence.getTaskId(), move, TEST_USER_ID);

        assertTrue(entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                definition.getId(), TEST_USER_ID, originalDate).isEmpty());
        assertEquals(1.0, entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                definition.getId(), TEST_USER_ID, movedDate).orElseThrow().getValue());
        assertTrue(taskRepository.findTaskByTaskId(occurrence.getTaskId()).orElseThrow().isCompleted());

        statService.recordEntry(definition.getId(), movedDate, 0.0, TEST_USER_ID);

        assertTrue(taskRepository.findTaskByTaskId(occurrence.getTaskId()).isEmpty());
    }

    @Test
    void movingLinkedOccurrenceRemainsAnExceptionWhenTheSeriesIsRescheduled() {
        StatDefinition definition = createNamedStatDefinition("Rescheduled exception", StatType.BOOLEAN);
        StatDefinition linkedDefinition = statService.createRecurringTask(definition.getId(), TEST_USER_ID);
        String seriesId = linkedDefinition.getRecurringTaskSeriesId();
        TaskSeries series = taskSeriesRepository.findById(seriesId).orElseThrow();
        Task occurrence = taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(seriesId).stream()
                .filter(task -> task.getSeriesOccurrenceAt().toLocalDate().isAfter(LocalDate.now()))
                .findFirst()
                .orElseThrow();
        LocalDate originalDate = occurrence.getSeriesOccurrenceAt().toLocalDate();
        LocalDateTime originalOccurrenceAt = occurrence.getSeriesOccurrenceAt();
        LocalDate movedDate = originalDate.plusDays(100);

        statService.recordEntry(definition.getId(), originalDate, 1.0, TEST_USER_ID);

        UpdateTaskRequest move = new UpdateTaskRequest();
        move.setScheduledPerformDateTime(movedDate.atTime(10, 0).toString());
        taskService.updateTask(occurrence.getTaskId(), move, TEST_USER_ID);

        TaskSeriesUpdateRequest update = new TaskSeriesUpdateRequest();
        update.setRecurrenceFrequency(TaskRecurrenceFrequency.WEEKLY);
        update.setStartDateTime(series.getStartDateTime().plusHours(1));
        update.setTimeZone(series.getTimeZone());
        taskSeriesService.updateSeries(seriesId, update, TEST_USER_ID);

        Task persistedOccurrence = taskRepository.findTaskByTaskId(occurrence.getTaskId()).orElseThrow();
        assertEquals(originalOccurrenceAt, persistedOccurrence.getSeriesOccurrenceAt());
        assertEquals(movedDate.atTime(10, 0), persistedOccurrence.getScheduledPerformDateTime());
        assertTrue(persistedOccurrence.isCompleted());
        assertTrue(entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                definition.getId(), TEST_USER_ID, originalDate).isEmpty());
        assertEquals(1.0, entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                definition.getId(), TEST_USER_ID, movedDate).orElseThrow().getValue());
    }

    @Test
    void reschedulingLinkedSeriesRetiresIncompleteOccurrencesAndPreservesCompletedOnes() {
        StatDefinition definition = createNamedStatDefinition("Rescheduled habit", StatType.BOOLEAN);
        StatDefinition linkedDefinition = statService.createRecurringTask(definition.getId(), TEST_USER_ID);
        String seriesId = linkedDefinition.getRecurringTaskSeriesId();
        TaskSeries series = taskSeriesRepository.findById(seriesId).orElseThrow();
        LocalDate startDate = series.getStartDateTime().toLocalDate();
        LocalDate retiredDate = startDate.plusDays(1);
        LocalDate completedDate = startDate.plusWeeks(1);
        LocalDate newOccurrenceDate = startDate.plusWeeks(2);
        LocalTime oldTime = series.getStartDateTime().toLocalTime();
        LocalTime newTime = oldTime.plusHours(1);

        statService.recordEntry(definition.getId(), retiredDate, 0.0, TEST_USER_ID);
        statService.recordEntry(definition.getId(), completedDate, 1.0, TEST_USER_ID);
        Task completedOccurrence = taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(seriesId).stream()
                .filter(task -> completedDate.equals(task.getSeriesOccurrenceAt().toLocalDate()))
                .findFirst()
                .orElseThrow();

        TaskSeriesUpdateRequest update = new TaskSeriesUpdateRequest();
        update.setRecurrenceFrequency(TaskRecurrenceFrequency.WEEKLY);
        update.setStartDateTime(startDate.atTime(newTime));
        update.setTimeZone(series.getTimeZone());
        var updatedSeries = taskSeriesService.updateSeries(seriesId, update, TEST_USER_ID);
        assertTrue(updatedSeries.statLinked());

        assertTrue(taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(seriesId).stream()
                .noneMatch(task -> retiredDate.equals(task.getSeriesOccurrenceAt().toLocalDate())
                        && oldTime.equals(task.getSeriesOccurrenceAt().toLocalTime())));

        List<Task> completedDateOccurrences = taskRepository
                .findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(seriesId).stream()
                .filter(task -> completedDate.equals(task.getSeriesOccurrenceAt().toLocalDate()))
                .toList();
        assertEquals(1, completedDateOccurrences.size());
        Task preservedOccurrence = completedDateOccurrences.get(0);
        assertEquals(completedOccurrence.getTaskId(), preservedOccurrence.getTaskId());
        assertEquals(completedDate.atTime(oldTime), preservedOccurrence.getSeriesOccurrenceAt());
        assertEquals(completedDate.atTime(oldTime), preservedOccurrence.getScheduledPerformDateTime());
        assertTrue(preservedOccurrence.isCompleted());
        assertFalse(preservedOccurrence.isSkipped());

        Task newOccurrence = taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(seriesId).stream()
                .filter(task -> newOccurrenceDate.equals(task.getSeriesOccurrenceAt().toLocalDate())
                        && newTime.equals(task.getSeriesOccurrenceAt().toLocalTime()))
                .findFirst()
                .orElseThrow();
        assertFalse(newOccurrence.isCompleted());
        statService.recordEntry(definition.getId(), newOccurrenceDate, 1.0, TEST_USER_ID);
        assertTrue(taskRepository.findTaskByTaskId(newOccurrence.getTaskId()).orElseThrow().isCompleted());
        assertEquals(0.0, entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                definition.getId(), TEST_USER_ID, retiredDate).orElseThrow().getValue());
        assertEquals(1.0, entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                definition.getId(), TEST_USER_ID, completedDate).orElseThrow().getValue());
        assertEquals(1.0, entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                definition.getId(), TEST_USER_ID, newOccurrenceDate).orElseThrow().getValue());
    }

    @Test
    void booleanStatCanUseSelectedWeekdaysForItsRecurringTask() {
        StatDefinition definition = createNamedStatDefinition("Workout", StatType.BOOLEAN);

        StatDefinition linked = statService.createRecurringTask(
                definition.getId(), TEST_USER_ID, "UTC",
                org.osama.task.recurrence.TaskRecurrenceFrequency.CUSTOM,
                List.of(DayOfWeek.MONDAY, DayOfWeek.WEDNESDAY), "08:30");

        List<Task> occurrences = taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(
                linked.getRecurringTaskSeriesId());

        assertFalse(occurrences.isEmpty());
        assertEquals(LocalTime.of(8, 30), occurrences.get(0).getScheduledPerformDateTime().toLocalTime());
        assertTrue(occurrences.stream()
                .allMatch(task -> task.getSeriesOccurrenceAt().getDayOfWeek() == DayOfWeek.MONDAY
                        || task.getSeriesOccurrenceAt().getDayOfWeek() == DayOfWeek.WEDNESDAY));
    }

    @Test
    void scheduledDatesAreTheDaysItsRecurringTaskFallsOn() {
        StatDefinition definition = createNamedStatDefinition("Stretch", StatType.BOOLEAN);
        StatDefinition linked = statService.createRecurringTask(
                definition.getId(), TEST_USER_ID, "UTC",
                org.osama.task.recurrence.TaskRecurrenceFrequency.CUSTOM,
                List.of(DayOfWeek.MONDAY, DayOfWeek.WEDNESDAY), "08:30");
        LocalDate from = LocalDate.now(ZoneId.of("UTC"));
        LocalDate to = from.plusDays(13);

        List<LocalDate> scheduled = statService.getScheduledDates(linked.getId(), from, to, TEST_USER_ID);

        assertFalse(scheduled.isEmpty());
        assertTrue(scheduled.stream().allMatch(date -> !date.isBefore(from) && !date.isAfter(to)));
        assertTrue(scheduled.stream().allMatch(date -> date.getDayOfWeek() == DayOfWeek.MONDAY
                || date.getDayOfWeek() == DayOfWeek.WEDNESDAY));
    }

    @Test
    void aStatWithoutLinkedTasksHasNoScheduledDates() {
        StatDefinition definition = createNamedStatDefinition("Walked", StatType.BOOLEAN);
        LocalDate today = LocalDate.now();

        assertEquals(List.of(), statService.getScheduledDates(
                definition.getId(), today.minusDays(4), today, TEST_USER_ID));
    }

    @Test
    void booleanStatKeepsAnEligibleCurrentDayWhenTheSelectedTimeHasPassed() {
        ZoneId timeZone = ZoneId.of("UTC");
        LocalDate today = LocalDate.now(timeZone);
        LocalTime timeEarlierToday = LocalTime.now(timeZone).minusMinutes(2);
        String requestedTime = timeEarlierToday.format(DateTimeFormatter.ofPattern("HH:mm"));
        StatDefinition definition = createNamedStatDefinition("Read", StatType.BOOLEAN);

        StatDefinition linked = statService.createRecurringTask(
                definition.getId(), TEST_USER_ID, timeZone.getId(),
                org.osama.task.recurrence.TaskRecurrenceFrequency.CUSTOM,
                List.of(today.getDayOfWeek(), today.plusDays(1).getDayOfWeek()), requestedTime);

        Task firstOccurrence = taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(
                        linked.getRecurringTaskSeriesId()).get(0);

        assertEquals(today, firstOccurrence.getSeriesOccurrenceAt().toLocalDate());
        assertEquals(today.atTime(timeEarlierToday.withSecond(0).withNano(0)),
                firstOccurrence.getScheduledPerformDateTime());
    }

    @Test
    void recurringTaskScheduleCanBeChangedAndItsSeriesCanBeDeleted() {
        StatDefinition definition = createNamedStatDefinition("Scheduled habit", StatType.BOOLEAN);
        StatDefinition linked = statService.createRecurringTask(definition.getId(), TEST_USER_ID);
        String seriesId = linked.getRecurringTaskSeriesId();

        statService.updateRecurringTask(
                definition.getId(), TEST_USER_ID, "UTC",
                org.osama.task.recurrence.TaskRecurrenceFrequency.CUSTOM,
                List.of(DayOfWeek.SUNDAY, DayOfWeek.THURSDAY), "07:15");

        assertEquals("SUNDAY,THURSDAY",
                taskSeriesRepository.findById(seriesId).orElseThrow().getRecurrenceDaysOfWeek());
        assertEquals(LocalTime.of(7, 15),
                taskSeriesRepository.findById(seriesId).orElseThrow().getStartDateTime().toLocalTime());

        StatDefinition deleted = statService.deleteRecurringTaskSeries(definition.getId(), TEST_USER_ID);

        assertNull(deleted.getRecurringTaskSeriesId());
        assertTrue(taskSeriesRepository.findById(seriesId).isEmpty());
        assertTrue(taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(seriesId).isEmpty());
    }

    @Test
    void deletingStatLinkedTaskRecordsNoAndUndoRestoresPreviousEntry() {
        StatDefinition definition = statService.createDefinition("Read", "description", StatType.BOOLEAN,
                null, null, StatMorality.NEUTRAL, null, false, TaskRecurrenceFrequency.DAILY,
                null, null, null, List.of(StatType.DURATION), TEST_USER_ID);
        LocalDate date = LocalDate.now().minusDays(1);
        Task task = statService.startFocusTask(definition.getId(), "Read", null, "UTC",
                date.atTime(9, 0).toString(), null, TEST_USER_ID);
        statService.recordEntry(definition.getId(), date, 1.0, StatEntryStatus.RECORDED,
                Map.of(StatType.DURATION, 75.0), TEST_USER_ID);

        TaskDeletionReceipt receipt = taskService.deleteTask(task.getTaskId(), TEST_USER_ID);

        StatEntry deletedTaskEntry = entryRepository
                .findByStatDefinitionIdAndUserIdAndDate(definition.getId(), TEST_USER_ID, date)
                .orElseThrow();
        assertEquals(0.0, deletedTaskEntry.getValue());
        assertEquals(StatEntryStatus.RECORDED, deletedTaskEntry.getStatus());
        assertEquals(Map.of(StatType.DURATION, 75.0), deletedTaskEntry.getAdditionalValues());

        taskService.restoreTaskDeletion(receipt, TEST_USER_ID);

        StatEntry restoredEntry = entryRepository
                .findByStatDefinitionIdAndUserIdAndDate(definition.getId(), TEST_USER_ID, date)
                .orElseThrow();
        assertEquals(1.0, restoredEntry.getValue());
        assertEquals(StatEntryStatus.RECORDED, restoredEntry.getStatus());
        assertEquals(Map.of(StatType.DURATION, 75.0), restoredEntry.getAdditionalValues());
    }

    @Test
    void deletingLinkedStatTaskCreatesNoEntryAndUndoRemovesItAgain() {
        StatDefinition definition = createNamedStatDefinition("Meditate", StatType.BOOLEAN);
        LocalDate date = LocalDate.now().minusDays(2);
        Task task = statService.startFocusTask(definition.getId(), "Meditate", null, "UTC",
                date.atTime(9, 0).toString(), null, TEST_USER_ID);

        TaskDeletionReceipt receipt = taskService.deleteTask(task.getTaskId(), TEST_USER_ID);

        assertEquals(0.0, entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                definition.getId(), TEST_USER_ID, date).orElseThrow().getValue());

        taskService.restoreTaskDeletion(receipt, TEST_USER_ID);

        assertTrue(entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                definition.getId(), TEST_USER_ID, date).isEmpty());
    }

    @Test
    void statRecurringTaskPriorityAppliesToAllOccurrences() {
        StatDefinition definition = createNamedStatDefinition("Priority habit", StatType.BOOLEAN);
        StatDefinition linked = statService.createRecurringTask(
                definition.getId(), TEST_USER_ID, "UTC",
                org.osama.task.recurrence.TaskRecurrenceFrequency.DAILY,
                null, "08:30", 9);
        String seriesId = linked.getRecurringTaskSeriesId();

        assertTrue(taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(seriesId)
                .stream().allMatch(task -> task.getImportance() == 9));

        statService.updateRecurringTask(
                definition.getId(), TEST_USER_ID, "UTC",
                org.osama.task.recurrence.TaskRecurrenceFrequency.DAILY,
                null, "08:30", 6);

        assertEquals(6, taskSeriesRepository.findById(seriesId).orElseThrow().getImportance());
        assertTrue(taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(seriesId)
                .stream().allMatch(task -> task.getImportance() == 6));
    }

    @Test
    void startingFocusCreatesScheduledLinkedTaskWithPriority() {
        StatDefinition definition = createNamedStatDefinition("Writing", StatType.BOOLEAN);

        Task task = statService.startFocusTask(definition.getId(), "Deep writing", 9, "UTC", TEST_USER_ID);

        assertEquals("Deep writing", task.getName());
        assertEquals(9, task.getImportance());
        assertNotNull(task.getScheduledPerformDateTime());
        assertEquals("Deep writing", definitionRepository.findById(definition.getId()).orElseThrow()
                .getFocusTaskName());
    }

    @Test
    void linkedBooleanStatExposesFocusTimeForItsRecurringOccurrences() {
        StatDefinition definition = statService.createDefinition(
                "Daily focus", null, StatType.BOOLEAN, null, null,
                StatMorality.NEUTRAL, null, true, TEST_USER_ID);
        LocalDate today = LocalDate.now();
        Task todayTask = taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(
                        definition.getRecurringTaskSeriesId()).stream()
                .filter(task -> today.equals(task.getSeriesOccurrenceAt().toLocalDate()))
                .findFirst()
                .orElseThrow();

        TaskSession focusSession = new TaskSession();
        focusSession.setSessionId("daily-focus-session");
        focusSession.setAssociatedTaskId(todayTask.getTaskId());
        focusSession.setPomodoro(true);
        focusSession.setActive(false);
        focusSession.setRunning(false);
        focusSession.setTotalSessionTime(Duration.ofMinutes(25));
        focusSession.setStartTime(today.atTime(9, 0));
        focusSession.setEndTime(today.atTime(9, 25));
        taskSessionRepository.save(focusSession);

        Map<LocalDate, Long> focusByDate = statService.getFocusTime(
                        definition.getId(), today.minusDays(1), today, TEST_USER_ID).stream()
                .collect(java.util.stream.Collectors.toMap(StatFocusTimeEntryResponse::date,
                        StatFocusTimeEntryResponse::totalFocusSeconds));

        assertEquals(Map.of(today, Duration.ofMinutes(25).toSeconds()), focusByDate);
    }

    @Test
    void focusTaskLinkIncludesCompletedTasksByNameAndIgnoresNonPomodoroSessions() {
        StatDefinition definition = createNamedStatDefinition("Writing", StatType.BOOLEAN);
        LocalDate today = LocalDate.now();
        Task completedWrite = createTask("Write");
        Task currentWrite = createTask("write");
        Task unrelatedTask = createTask("Read");

        UpdateTaskRequest completeTask = new UpdateTaskRequest();
        completeTask.setCompleted(true);
        taskService.updateTask(completedWrite.getTaskId(), completeTask, TEST_USER_ID);

        taskSessionRepository.save(session("completed-write-session", completedWrite.getTaskId(),
                true, today.minusDays(1), 25));
        taskSessionRepository.save(session("current-write-session", currentWrite.getTaskId(),
                true, today, 15));
        taskSessionRepository.save(session("unrelated-session", unrelatedTask.getTaskId(),
                true, today, 40));
        taskSessionRepository.save(session("regular-write-session", currentWrite.getTaskId(),
                false, today, 90));

        StatDefinition linked = statService.linkFocusTask(definition.getId(), "  WRITE  ", TEST_USER_ID);

        Map<LocalDate, Long> focusByDate = statService.getFocusTime(
                        linked.getId(), today.minusDays(1), today, TEST_USER_ID).stream()
                .collect(java.util.stream.Collectors.toMap(StatFocusTimeEntryResponse::date,
                        StatFocusTimeEntryResponse::totalFocusSeconds));

        assertEquals("WRITE", linked.getFocusTaskName());
        assertEquals(Map.of(
                today.minusDays(1), Duration.ofMinutes(25).toSeconds(),
                today, Duration.ofMinutes(15).toSeconds()), focusByDate);

        StatDefinition unlinked = statService.unlinkFocusTask(linked.getId(), TEST_USER_ID);

        assertNull(unlinked.getFocusTaskName());
        assertTrue(statService.getFocusTime(unlinked.getId(), today.minusDays(1), today, TEST_USER_ID).isEmpty());
    }

    @Test
    void focusTaskLinkSupportsMultipleTaskNamesAndRemovingOne() {
        StatDefinition definition = createNamedStatDefinition("Deep work", StatType.BOOLEAN);
        LocalDate today = LocalDate.now();
        Task writingTask = createTask("Writing");
        Task planningTask = createTask("Planning");

        taskSessionRepository.save(session("writing-session", writingTask.getTaskId(), true, today, 25));
        taskSessionRepository.save(session("planning-session", planningTask.getTaskId(), true, today, 15));

        statService.linkFocusTask(definition.getId(), "writing", TEST_USER_ID);
        StatDefinition linkedBoth = statService.linkFocusTask(definition.getId(), "Planning", TEST_USER_ID);

        assertEquals(Set.of("Planning", "writing"), Set.copyOf(linkedBoth.getFocusTaskNames()));
        assertEquals(Duration.ofMinutes(40).toSeconds(), statService.getFocusTime(
                definition.getId(), today, today, TEST_USER_ID).getFirst().totalFocusSeconds());

        StatDefinition linkedPlanningOnly = statService.unlinkFocusTask(
                definition.getId(), "writing", TEST_USER_ID);

        assertEquals(List.of("Planning"), linkedPlanningOnly.getFocusTaskNames());
        assertEquals(Duration.ofMinutes(15).toSeconds(), statService.getFocusTime(
                definition.getId(), today, today, TEST_USER_ID).getFirst().totalFocusSeconds());
        assertEquals("Planning", linkedPlanningOnly.getFocusTaskName());
    }

    @Test
    void booleanStatCanCreateAndDisconnectRecurringTaskWithoutDeletingData() {
        StatDefinition definition = statService.createDefinition(
                "Daily reading", "description", StatType.BOOLEAN, null, null,
                StatMorality.NEUTRAL, null, true, TEST_USER_ID);
        String seriesId = definition.getRecurringTaskSeriesId();
        assertNotNull(seriesId);
        List<Task> tasksBeforeDisconnect = taskRepository
                .findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(seriesId);

        statService.recordEntry(definition.getId(), LocalDate.now(), 1.0, TEST_USER_ID);
        StatDefinition disconnected = statService.disconnectRecurringTask(definition.getId(), TEST_USER_ID);

        assertNull(disconnected.getRecurringTaskSeriesId());
        assertEquals(tasksBeforeDisconnect.size(),
                taskRepository.findAllByTaskSeriesIdOrderBySeriesOccurrenceAtAsc(seriesId).size());
        assertEquals(1.0, entryRepository.findByStatDefinitionIdAndUserIdAndDate(
                definition.getId(), TEST_USER_ID, LocalDate.now()).orElseThrow().getValue());
    }

    StatDefinition createStatDefinition(StatType statType, Double minValue, Double maxValue) {
        return statService.createDefinition("name", "description",
                statType, minValue, maxValue, TEST_USER_ID);
    }

    private StatDefinition createNamedStatDefinition(String name, StatType type) {
        return createNamedStatDefinition(name, type, null, null);
    }

    private StatDefinition createNamedStatDefinition(String name, StatType type,
                                                     Double minValue, Double maxValue) {
        return statService.createDefinition(name, "description", type, minValue, maxValue, TEST_USER_ID);
    }

    private Task createTask(String name) {
        NewTaskRequest request = new NewTaskRequest();
        request.setName(name);
        request.setDescription("");
        request.setScheduledPerformDateTime("");
        return taskService.createTask(request, TEST_USER_ID);
    }

    private TaskSession session(String sessionId, String taskId, boolean pomodoro,
                                LocalDate date, long minutes) {
        TaskSession session = new TaskSession();
        session.setSessionId(sessionId);
        session.setAssociatedTaskId(taskId);
        session.setPomodoro(pomodoro);
        session.setActive(false);
        session.setRunning(false);
        session.setTotalSessionTime(Duration.ofMinutes(minutes));
        LocalDateTime start = date.atTime(9, 0);
        session.setStartTime(start);
        session.setEndTime(start.plusMinutes(minutes));
        return session;
    }
}
