package org.osama.path;

import lombok.RequiredArgsConstructor;
import org.osama.stat.StatEntry;
import org.osama.stat.StatEntryRepository;
import org.osama.stat.StatEntryStatus;
import org.osama.stat.StatFocusTimeEntryResponse;
import org.osama.stat.StatService;
import org.osama.stat.StatType;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Loads the daily values signal inputs are scored on: logged stat entries, or focus time from sessions. */
@Component
@RequiredArgsConstructor
class SignalValueLoader {
    private static final double SECONDS_PER_MINUTE = 60;

    private final StatEntryRepository entryRepository;
    private final StatService statService;

    /** A stat measured one way; inputs sharing both share their values. */
    record Measure(String statDefinitionId, String valueSource) {
        static Measure of(PathSignalInput input) {
            return new Measure(input.getStatDefinitionId(), input.getValueSource());
        }
    }

    /** Values per day for every input whose stat is in {@code definitionIds}; inputs of deleted stats are absent. */
    Map<Measure, Map<LocalDate, Double>> load(Collection<PathSignal> signals, Set<String> definitionIds,
                                              LocalDate from, LocalDate to, String userId) {
        Map<String, List<StatEntry>> entries = new HashMap<>();
        Map<Measure, Map<LocalDate, Double>> values = new HashMap<>();
        signals.stream()
                .flatMap(signal -> signal.getInputs().stream())
                .map(Measure::of)
                .filter(measure -> definitionIds.contains(measure.statDefinitionId()))
                .distinct()
                .forEach(measure -> {
                    String statId = measure.statDefinitionId();
                    values.put(measure, PathSignalInput.FOCUS_TIME.equals(measure.valueSource())
                            ? focusMinutes(statService.getFocusTime(statId, from, to, userId))
                            : loggedValues(entries.computeIfAbsent(statId, id -> entryRepository
                                    .findAllByStatDefinitionIdAndUserIdAndDateBetween(id, userId, from, to)),
                                    measure.valueSource()));
                });
        return values;
    }

    private static Map<LocalDate, Double> focusMinutes(List<StatFocusTimeEntryResponse> focusTime) {
        Map<LocalDate, Double> minutes = new HashMap<>();
        focusTime.forEach(day -> minutes.put(day.date(), day.totalFocusSeconds() / SECONDS_PER_MINUTE));
        return minutes;
    }

    /** Recorded values per day from the chosen source; not-planned days and days missing that input are unlogged. */
    private static Map<LocalDate, Double> loggedValues(List<StatEntry> entries, String valueSource) {
        Map<LocalDate, Double> values = new HashMap<>();
        boolean mainValue = PathSignalInput.MAIN_VALUE.equals(valueSource);
        StatType additional = mainValue ? null : StatType.valueOf(valueSource);
        for (StatEntry entry : entries) {
            if (entry.getStatus() == StatEntryStatus.NOT_PLANNED) continue;
            Double value = mainValue ? Double.valueOf(entry.getValue()) : entry.getAdditionalValues().get(additional);
            if (value != null) values.put(entry.getDate(), value);
        }
        return values;
    }
}
