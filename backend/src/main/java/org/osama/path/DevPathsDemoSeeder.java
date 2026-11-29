package org.osama.path;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.osama.path.scoring.InputDirection;
import org.osama.path.scoring.InputScoring;
import org.osama.path.scoring.SignalCombine;
import org.osama.project.CheckpointAggregation;
import org.osama.project.CheckpointRequest;
import org.osama.project.CheckpointService;
import org.osama.stat.StatDefinition;
import org.osama.stat.StatDefinitionRepository;
import org.osama.stat.StatMorality;
import org.osama.stat.StatService;
import org.osama.stat.StatType;
import org.osama.user.User;
import org.osama.user.UserRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.annotation.Profile;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.List;
import java.util.Random;
import java.util.function.Function;

/**
 * Development only, and only when {@code SEED_PATHS_DEMO=true}: gives every user who has no paths
 * a year of example stats and five paths with milestones and checkpoints, so the Paths page has
 * something to draw. Example stats reuse no existing stat: a name already taken gets " (demo)".
 */
@Slf4j
@Component
@Profile("dev")
@RequiredArgsConstructor
public class DevPathsDemoSeeder {
    private static final int HISTORY_DAYS = 371;

    private final UserRepository userRepository;
    private final PathRepository pathRepository;
    private final PathService pathService;
    private final MilestoneService milestoneService;
    private final CheckpointService checkpointService;
    private final StatService statService;
    private final StatDefinitionRepository definitionRepository;

    @Value("${app.dev.seed-paths-demo:false}")
    private boolean enabled;

    @EventListener(ApplicationReadyEvent.class)
    @Transactional
    public void seed() {
        if (!enabled) return;
        LocalDate today = LocalDate.now();
        for (User user : userRepository.findAll()) {
            if (pathRepository.countByUserId(user.getId()) > 0) continue;
            seedUser(user.getId(), today);
            log.info("Development Paths demo created: userId={}", user.getId());
        }
    }

    private void seedUser(String userId, LocalDate today) {
        Random random = new Random(42);
        StatDefinition gym = stat("Gym", StatType.BOOLEAN, StatMorality.GOOD, null, null, userId);
        StatDefinition words = stat("Words", StatType.NUMBER, null, null, "words", userId);
        StatDefinition deepWork = stat("Deep work", StatType.DURATION, null, null, null, userId);
        StatDefinition savings = stat("Savings", StatType.NUMBER, null, null, "€", userId);
        StatDefinition takeaways = stat("Takeaways", StatType.NUMBER, StatMorality.BAD, 0.0, null, userId);
        StatDefinition protein = stat("Protein", StatType.NUMBER, null, null, "g", userId);
        StatDefinition meditation = stat("Meditation", StatType.BOOLEAN, StatMorality.GOOD, null, null, userId);

        // Steady, with a slump in late summer and a weaker last fortnight.
        log(gym, today, userId, daysAgo -> {
            boolean slump = daysAgo > 90 && daysAgo < 115;
            double chance = slump ? 0.1 : daysAgo < 14 ? 0.3 : 0.5;
            return random.nextDouble() < chance ? 1.0 : null;
        });
        // Writing picked up after a two-month gap; recently about 300 words a day.
        log(words, today, userId, daysAgo -> {
            if (daysAgo > 150 && daysAgo < 210) return null;
            if (random.nextDouble() < 0.3) return null;
            return (double) Math.round((daysAgo < 60 ? 420 : 300) + random.nextGaussian() * 120);
        });
        // Weekday deep work, around 2h, strong lately.
        log(deepWork, today, userId, daysAgo -> {
            DayOfWeek day = today.minusDays(daysAgo).getDayOfWeek();
            if (day == DayOfWeek.SATURDAY || day == DayOfWeek.SUNDAY || random.nextDouble() < 0.15) return null;
            return (double) Math.max(30, Math.round(120 + random.nextGaussian() * 40));
        });
        // A weekly balance, climbing from €4k to about €7.4k.
        log(savings, today, userId, daysAgo -> daysAgo % 7 == 0
                ? (double) Math.round(4_000 + (HISTORY_DAYS - daysAgo) * 9.2 + random.nextGaussian() * 80)
                : null);
        log(takeaways, today, userId, daysAgo -> random.nextDouble() < (daysAgo < 30 ? 0.08 : 0.2) ? 1.0 : null);
        log(protein, today, userId, daysAgo -> random.nextDouble() < 0.15 ? null
                : (double) Math.round(115 + random.nextGaussian() * 20));
        log(meditation, today, userId, daysAgo -> random.nextDouble() < 0.7 ? 1.0 : null);

        writer(words, today, userId);
        engineer(deepWork, today, userId);
        money(savings, takeaways, today, userId);
        body(gym, protein, today, userId);
        pathService.createPath(new PathRequest("Mind", "#8DE2D6", "mind", null, null, signal(SignalCombine.AVERAGE,
                input(meditation, InputScoring.TIMES, 5, null))), userId);
    }

    private void writer(StatDefinition words, LocalDate today, String userId) {
        PathResponse path = pathService.createPath(new PathRequest("Writer", "#A395F2", "writer", null, null,
                signal(SignalCombine.AVERAGE, input(words, InputScoring.TOTAL, 2_600, null))), userId);
        MilestoneResponse rewrite = milestone(path, "Finish the rewrite", today.plusMonths(8), today, userId);
        LocalDate start = today.minusDays(60);
        checkpoint(rewrite, "Ch14 done", today.plusDays(33), words, CheckpointAggregation.SUM, start, 70_100, 80_000, today, userId);
        checkpoint(rewrite, "Act II done", today.plusDays(90), words, CheckpointAggregation.SUM, start, 70_100, 99_000, today, userId);
        checkpoint(rewrite, "Ch21", today.plusDays(154), words, CheckpointAggregation.SUM, start, 70_100, 115_000, today, userId);
        milestone(path, "Edit it", null, today, userId);
        milestone(path, "Find a publisher", null, today, userId);
    }

    private void engineer(StatDefinition deepWork, LocalDate today, String userId) {
        PathResponse path = pathService.createPath(new PathRequest("Engineer", "#7FB2F5", "engineer", null, null,
                signal(SignalCombine.AVERAGE, input(deepWork, InputScoring.TOTAL, 600, null))), userId);
        // Reached months ago, so it is drawn as a done ring on the past road.
        MilestoneResponse released = milestone(path, "Desktop app released", today.minusMonths(5), today, userId);
        checkpoint(released, "40 deep work days", null, deepWork, CheckpointAggregation.COUNT_DAYS,
                today.minusDays(300), 0, 40, today, userId);
        MilestoneResponse ship = milestone(path, "Ship Paths", today.plusMonths(2), today, userId);
        checkpoint(ship, "Model and API", today.plusDays(16), deepWork, CheckpointAggregation.COUNT_DAYS,
                today.minusDays(14), 0, 20, today, userId);
        checkpoint(ship, "Page polished", today.plusDays(50), deepWork, CheckpointAggregation.COUNT_DAYS,
                today.minusDays(14), 0, 45, today, userId);
        milestone(path, "Portfolio refresh", today.plusMonths(6), today, userId);
    }

    private void money(StatDefinition savings, StatDefinition takeaways, LocalDate today, String userId) {
        PathResponse path = pathService.createPath(new PathRequest("Money", "#E9B872", "money", null, null,
                signal(SignalCombine.AVERAGE, input(takeaways, InputScoring.TIMES, 1, InputDirection.LESS_IS_BETTER))), userId);
        MilestoneResponse card = milestone(path, "First €5k saved", today.minusMonths(7), today, userId);
        checkpoint(card, "€5k", null, savings, CheckpointAggregation.LATEST, today.minusDays(HISTORY_DAYS), 0, 5_000, today, userId);
        MilestoneResponse fund = milestone(path, "Emergency fund €10k", today.plusMonths(4), today, userId);
        checkpoint(fund, "€7.8k", today.plusDays(32), savings, CheckpointAggregation.LATEST, today.minusDays(30), 0, 7_800, today, userId);
        checkpoint(fund, "€9k", today.plusDays(78), savings, CheckpointAggregation.LATEST, today.minusDays(30), 0, 9_000, today, userId);
        checkpoint(fund, "€10k", today.plusMonths(4), savings, CheckpointAggregation.LATEST, today.minusDays(30), 0, 10_000, today, userId);
    }

    private void body(StatDefinition gym, StatDefinition protein, LocalDate today, String userId) {
        PathResponse path = pathService.createPath(new PathRequest("Body", "#F08E84", "body", null, null,
                signal(SignalCombine.WEAKEST,
                        input(gym, InputScoring.TIMES, 3, null),
                        input(protein, InputScoring.DAYS_MET, 120, null))), userId);
        MilestoneResponse marathon = milestone(path, "Half marathon", today.plusMonths(5), today, userId);
        checkpoint(marathon, "30 training days", today.plusDays(45), gym, CheckpointAggregation.COUNT_DAYS,
                today.minusDays(30), 0, 30, today, userId);
        checkpoint(marathon, "60 training days", today.plusMonths(4), gym, CheckpointAggregation.COUNT_DAYS,
                today.minusDays(30), 0, 60, today, userId);
    }

    private StatDefinition stat(String name, StatType type, StatMorality morality, Double threshold, String unit, String userId) {
        String free = definitionRepository.findByUserIdAndNameIgnoreCase(userId, name).isPresent() ? name + " (demo)" : name;
        return statService.createDefinition(free, null, type, null, null, morality, threshold, false, null, null, null, null,
                List.of(), unit, null, false, userId);
    }

    /** Records {@code value(daysAgo)} for each of the last {@link #HISTORY_DAYS} days; null leaves a day unlogged. */
    private void log(StatDefinition definition, LocalDate today, String userId, Function<Integer, Double> value) {
        for (int daysAgo = HISTORY_DAYS - 1; daysAgo >= 0; daysAgo--) {
            Double logged = value.apply(daysAgo);
            if (logged != null) statService.recordEntry(definition.getId(), today.minusDays(daysAgo), logged, userId);
        }
    }

    private static SignalRequest signal(SignalCombine combine, SignalInputRequest... inputs) {
        return new SignalRequest(combine, List.of(inputs));
    }

    private static SignalInputRequest input(StatDefinition stat, InputScoring scoring, double target, InputDirection direction) {
        return new SignalInputRequest(stat.getId(), null, direction, scoring, target, null);
    }

    private MilestoneResponse milestone(PathResponse path, String name, LocalDate targetDate, LocalDate today, String userId) {
        return milestoneService.createMilestone(path.id(), new MilestoneRequest(name, targetDate), today, userId);
    }

    private void checkpoint(MilestoneResponse milestone, String name, LocalDate targetDate, StatDefinition stat,
                            CheckpointAggregation aggregation, LocalDate countFrom, double baseline, double target,
                            LocalDate today, String userId) {
        CheckpointRequest request = new CheckpointRequest(name, targetDate, stat.getId(), aggregation, baseline, target);
        request.setCountFrom(countFrom);
        checkpointService.createCheckpoint(milestone.projectId(), request, today, userId);
    }
}
