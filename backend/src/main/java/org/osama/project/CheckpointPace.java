package org.osama.project;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.TreeMap;

/**
 * Pure pace projection: when a checkpoint would be reached if the user keeps the rate of the
 * last {@link #WINDOW_DAYS} days. Null when it is already reached, when there is no progress to
 * project from, or when that pace would take longer than {@link #MAX_DAYS}.
 */
public final class CheckpointPace {
    public static final int WINDOW_DAYS = 28;
    static final int MAX_DAYS = 3650;

    private CheckpointPace() {
    }

    public static LocalDate projectedOn(CheckpointMetric metric, Map<LocalDate, Double> loggedValues,
                                        CheckpointProgress progress, LocalDate today) {
        if (progress.reached() || progress.current() == null) return null;
        LocalDate windowStart = later(metric.countFrom(), today.minusDays(WINDOW_DAYS - 1));
        if (windowStart.isAfter(today)) return null;
        TreeMap<LocalDate, Double> window = new TreeMap<>();
        loggedValues.forEach((date, value) -> {
            if (!date.isBefore(windowStart) && !date.isAfter(today)) window.put(date, value);
        });
        return switch (metric.aggregation()) {
            case SUM, COUNT_DAYS -> accumulating(metric, window, progress.current(), windowStart, today);
            case LATEST -> trending(metric, window, progress.current(), today);
        };
    }

    private static LocalDate accumulating(CheckpointMetric metric, TreeMap<LocalDate, Double> window, double current,
                                          LocalDate windowStart, LocalDate today) {
        double gained = metric.aggregation() == CheckpointAggregation.SUM
                ? window.values().stream().mapToDouble(Double::doubleValue).sum()
                : window.values().stream().filter(value -> value != 0).count();
        long days = ChronoUnit.DAYS.between(windowStart, today) + 1;
        return at(today, metric.targetValue() - current, gained / days);
    }

    // The trend between the first and last values logged in the window.
    private static LocalDate trending(CheckpointMetric metric, TreeMap<LocalDate, Double> window, double current, LocalDate today) {
        if (window.size() < 2) return null;
        long span = ChronoUnit.DAYS.between(window.firstKey(), window.lastKey());
        if (span <= 0) return null;
        double perDay = (window.lastEntry().getValue() - window.firstEntry().getValue()) / span;
        return metric.falling()
                ? at(today, current - metric.targetValue(), -perDay)
                : at(today, metric.targetValue() - current, perDay);
    }

    private static LocalDate at(LocalDate today, double remaining, double perDay) {
        if (remaining <= 0) return today;
        if (perDay <= 0) return null;
        double days = Math.ceil(remaining / perDay);
        return days > MAX_DAYS ? null : today.plusDays((long) days);
    }

    private static LocalDate later(LocalDate a, LocalDate b) {
        return a.isAfter(b) ? a : b;
    }
}
