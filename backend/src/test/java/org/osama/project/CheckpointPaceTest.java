package org.osama.project;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

class CheckpointPaceTest {
    private static final LocalDate TODAY = LocalDate.of(2026, 11, 28);
    private static final LocalDate LONG_AGO = LocalDate.of(2026, 1, 1);

    private static LocalDate project(CheckpointMetric metric, Map<LocalDate, Double> values) {
        return CheckpointPace.projectedOn(metric, values, CheckpointProgress.measure(metric, values, TODAY), TODAY);
    }

    /** {@code value} on each of the last {@code days} days, today included. */
    private static Map<LocalDate, Double> daily(double value, int days) {
        Map<LocalDate, Double> values = new HashMap<>();
        for (int offset = 0; offset < days; offset++) values.put(TODAY.minusDays(offset), value);
        return values;
    }

    @Test
    void aTotalIsProjectedAtTheLastFourWeeksRate() {
        // 100 words a day; 2,800 so far, 5,600 to go: 56 more days.
        CheckpointMetric words = new CheckpointMetric(CheckpointAggregation.SUM, LONG_AGO, 0, 8_400, false);

        assertEquals(TODAY.plusDays(56), project(words, daily(100, 28)));
    }

    @Test
    void olderProgressDoesNotSetThePace() {
        Map<LocalDate, Double> values = daily(50, 28);
        values.put(TODAY.minusDays(60), 10_000.0);
        // 11,400 so far, 1,400 to go at 50 a day.
        CheckpointMetric words = new CheckpointMetric(CheckpointAggregation.SUM, LONG_AGO, 0, 12_800, false);

        assertEquals(TODAY.plusDays(28), project(words, values));
    }

    @Test
    void aCheckpointStartedRecentlyUsesOnlyTheDaysSinceItsStart() {
        CheckpointMetric words = new CheckpointMetric(CheckpointAggregation.SUM, TODAY.minusDays(6), 0, 1_400, false);

        // 700 in 7 days is 100 a day; 700 to go.
        assertEquals(TODAY.plusDays(7), project(words, daily(100, 7)));
    }

    @Test
    void noRecentProgressMeansNoProjection() {
        CheckpointMetric words = new CheckpointMetric(CheckpointAggregation.SUM, LONG_AGO, 0, 1_000, false);

        assertNull(project(words, Map.of(TODAY.minusDays(40), 500.0)));
    }

    @Test
    void aReachedCheckpointHasNoProjection() {
        CheckpointMetric words = new CheckpointMetric(CheckpointAggregation.SUM, LONG_AGO, 0, 100, false);

        assertNull(project(words, daily(100, 3)));
    }

    @Test
    void aPaceThatWouldTakeYearsIsNotProjected() {
        CheckpointMetric words = new CheckpointMetric(CheckpointAggregation.SUM, LONG_AGO, 0, 10_000_000, false);

        assertNull(project(words, daily(1, 28)));
    }

    @Test
    void latestValuesFollowTheirTrend() {
        CheckpointMetric savings = new CheckpointMetric(CheckpointAggregation.LATEST, LONG_AGO, 0, 9_000, false);
        Map<LocalDate, Double> values = Map.of(TODAY.minusDays(20), 7_000.0, TODAY, 8_000.0);

        // 1,000 in 20 days is 50 a day; 1,000 to go.
        assertEquals(TODAY.plusDays(20), project(savings, values));
    }

    @Test
    void aFallingTargetFollowsAFallingTrend() {
        CheckpointMetric weight = new CheckpointMetric(CheckpointAggregation.LATEST, LONG_AGO, 0, 80, true);

        assertEquals(TODAY.plusDays(20), project(weight, Map.of(TODAY.minusDays(20), 84.0, TODAY, 82.0)));
        assertNull(project(weight, Map.of(TODAY.minusDays(20), 82.0, TODAY, 84.0)));
    }
}
