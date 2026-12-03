package org.osama.path;

import lombok.RequiredArgsConstructor;
import org.osama.path.SignalValueLoader.Measure;
import org.osama.path.scoring.InputWeekScore;
import org.osama.path.scoring.SignalScoring;
import org.osama.stat.StatDefinition;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** Loads stat values and scores signals with {@link SignalScoring}; holds no scoring rules itself. */
@Service
@RequiredArgsConstructor
public class PathOverviewService {
    static final int DEFAULT_WEEKS = 52;
    static final int MAX_WEEKS = 520;
    static final int PREVIEW_WEEKS = 8;

    private final PathRepository pathRepository;
    private final PathService pathService;
    private final SignalFactory signalFactory;
    private final SignalValueLoader valueLoader;
    private final MilestoneService milestoneService;

    /**
     * Weekly strengths from the week holding {@code from} through the current week.
     * {@code today} is the user's local date; weeks after it are not scored yet.
     */
    @Transactional(readOnly = true)
    public PathOverviewResponse getOverview(LocalDate from, LocalDate today, String userId) {
        LocalDate currentWeek = SignalScoring.weekStart(today);
        LocalDate firstWeek = firstWeek(from, currentWeek, DEFAULT_WEEKS);
        List<Path> paths = pathRepository.findAllByUserIdOrderByDisplayOrderAscNameAsc(userId);
        List<PathResponse> described = pathService.describe(paths, userId);
        List<PathSignal> signals = paths.stream().map(Path::getSignal).toList();
        Map<String, StatDefinition> definitions = signalFactory.definitionsFor(signals, userId);
        Map<Measure, Map<LocalDate, Double>> values = valueLoader.load(signals, definitions.keySet(), firstWeek, today, userId);
        Map<String, List<MilestoneResponse>> milestones = milestoneService.describe(
                paths.stream().map(Path::getId).toList(), today, userId);
        List<PathOverviewResponse.PathRoad> roads = new ArrayList<>();
        for (int index = 0; index < paths.size(); index++) {
            roads.add(new PathOverviewResponse.PathRoad(described.get(index),
                    scoreWeeks(paths.get(index).getSignal(), definitions, values, firstWeek, today),
                    milestones.getOrDefault(paths.get(index).getId(), List.of())));
        }
        return new PathOverviewResponse(today, pathService.getView(userId), roads);
    }

    /** How an unsaved signal would have scored the last few weeks. Nothing is saved. */
    @Transactional(readOnly = true)
    public SignalPreviewResponse preview(SignalRequest request, LocalDate today, String userId) {
        PathSignal signal = signalFactory.build(request, null, userId);
        Map<String, StatDefinition> definitions = signalFactory.definitionsFor(List.of(signal), userId);
        LocalDate firstWeek = SignalScoring.weekStart(today).minusWeeks(PREVIEW_WEEKS - 1);
        Map<Measure, Map<LocalDate, Double>> values = valueLoader.load(List.of(signal), definitions.keySet(), firstWeek, today, userId);
        return new SignalPreviewResponse(signalFactory.describe(signal, definitions),
                scoreWeeks(signal, definitions, values, firstWeek, today));
    }

    private static LocalDate firstWeek(LocalDate from, LocalDate currentWeek, int defaultWeeks) {
        LocalDate earliest = currentWeek.minusWeeks(MAX_WEEKS - 1);
        if (from == null) return currentWeek.minusWeeks(defaultWeeks - 1);
        LocalDate requested = SignalScoring.weekStart(from);
        if (requested.isAfter(currentWeek)) return currentWeek;
        return requested.isBefore(earliest) ? earliest : requested;
    }

    private static List<WeekStrength> scoreWeeks(PathSignal signal, Map<String, StatDefinition> definitions,
                                                 Map<Measure, Map<LocalDate, Double>> valuesByMeasure, LocalDate firstWeek,
                                                 LocalDate today) {
        List<PathSignalInput> inputs = signal.getInputs();
        List<Map<LocalDate, Double>> values = inputs.stream()
                .map(input -> valuesByMeasure.getOrDefault(Measure.of(input), Map.of()))
                .toList();
        List<Double> weights = inputs.stream().map(PathSignalInput::getWeight).toList();
        LocalDate currentWeek = SignalScoring.weekStart(today);
        List<WeekStrength> weeks = new ArrayList<>();
        for (LocalDate week = firstWeek; !week.isAfter(currentWeek); week = week.plusWeeks(1)) {
            int elapsed = week.equals(currentWeek)
                    ? (int) ChronoUnit.DAYS.between(week, today) + 1
                    : SignalScoring.DAYS_PER_WEEK;
            List<WeekStrength.InputResult> results = new ArrayList<>();
            for (int index = 0; index < inputs.size(); index++) {
                PathSignalInput input = inputs.get(index);
                StatDefinition definition = definitions.get(input.getStatDefinitionId());
                InputWeekScore score = definition == null
                        ? new InputWeekScore(0, 0)
                        : SignalScoring.scoreWeek(input.rule(), SignalFactory.facts(definition, input.getValueSource()),
                                values.get(index), week, elapsed);
                results.add(new WeekStrength.InputResult(score.score(), score.achieved()));
            }
            double strength = SignalScoring.combine(
                    results.stream().map(WeekStrength.InputResult::score).toList(), weights, signal.getCombineMethod());
            weeks.add(new WeekStrength(week, elapsed, strength, results));
        }
        return weeks;
    }
}
