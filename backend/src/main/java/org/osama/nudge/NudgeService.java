package org.osama.nudge;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.osama.task.TaskRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Remembers nudges and enforces their limits. Clients decide when one is due, because drifting is
 * judged from screen time, which never leaves the computer.
 */
@Service
@Slf4j
@RequiredArgsConstructor
public class NudgeService {
    static final int MAX_DAILY_LIMIT = 4;
    static final int POSTPONED_TIMES = 4;
    private static final int IGNORED_BEFORE_OFF = 3;
    private static final int RECENT_DAYS = 14;
    private static final int MAX_RESPONSE = 24;

    private final NudgePreferenceRepository preferenceRepository;
    private final NudgeRepository nudgeRepository;
    private final MorningPickRepository morningPickRepository;
    private final TaskRepository taskRepository;

    @Transactional(readOnly = true)
    public NudgeResponse get(LocalDate date, String userId) {
        return new NudgeResponse(date, NudgePreferenceDto.from(preferenceOf(userId)),
                morningPickRepository.findByUserIdAndDate(userId, date)
                        .map(pick -> new NudgeResponse.MorningDto(pick.getTaskId())).orElse(null),
                nudgeRepository.findAllByUserIdAndDateBetweenOrderByCreatedAtAsc(
                                userId, date.minusDays(RECENT_DAYS), date)
                        .stream().map(NudgeResponse.NudgeDto::from).toList(),
                taskRepository.findAllByUserIdAndCompletedFalseAndSkippedFalseAndScheduledPerformDateTimeIsNotNullAndPostponedCountGreaterThanEqualOrderByPostponedCountDesc(
                                userId, POSTPONED_TIMES)
                        .stream()
                        .map(task -> new NudgeResponse.PostponedTaskDto(
                                task.getTaskId(), task.getName(), task.getPostponedCount()))
                        .toList());
    }

    @Transactional
    public NudgePreferenceDto savePreference(NudgePreferenceDto request, String userId) {
        if (request.dailyLimit() < 1 || request.dailyLimit() > MAX_DAILY_LIMIT) {
            throw new IllegalArgumentException("Nudges a day must be between 1 and " + MAX_DAILY_LIMIT + ".");
        }
        NudgePreference preference = preferenceOf(userId);
        preference.setEnabled(request.enabled());
        preference.setDailyLimit(request.dailyLimit());
        preference.setForMe(request.forMe());
        preference.setDrift(request.drift());
        preference.setPath(request.path());
        preference.setPostponed(request.postponed());
        preference.setChangedAt(Instant.now());
        return NudgePreferenceDto.from(preferenceRepository.save(preference));
    }

    @Transactional
    public NudgeResponse saveMorning(LocalDate date, String taskId, String userId) {
        if (taskId != null && taskRepository.findTaskByTaskIdAndUserId(taskId, userId).isEmpty()) {
            throw new IllegalArgumentException("That task does not exist.");
        }
        MorningPick pick = morningPickRepository.findByUserIdAndDate(userId, date).orElseGet(() -> {
            MorningPick created = new MorningPick();
            created.setId(UUID.randomUUID().toString());
            created.setUserId(userId);
            created.setDate(date);
            return created;
        });
        pick.setTaskId(taskId);
        morningPickRepository.save(pick);
        return get(date, userId);
    }

    /**
     * Records a nudge before it is shown. The caller shows it only if the returned state contains it:
     * it is refused when the kind is off, the day's limit is used, or the kind was just turned off
     * because the last three were ignored.
     */
    @Transactional
    public NudgeResponse show(LocalDate date, NudgeKind kind, String subject, String userId) {
        if (kind == null || subject == null || subject.isBlank()) {
            throw new IllegalArgumentException("A nudge needs a kind and a subject.");
        }
        NudgePreference preference = preferenceOf(userId);
        boolean allowed = preference.allows(kind)
                && nudgeRepository.findByUserIdAndDateAndKind(userId, date, kind).isEmpty()
                && nudgeRepository.countByUserIdAndDate(userId, date) < preference.getDailyLimit();
        if (allowed && lastOnesIgnored(preference, kind, date)) {
            preference.turnOff(kind);
            preferenceRepository.save(preference);
            log.info("Nudge kind turned off after being ignored: userId={} kind={}", userId, kind);
        } else if (allowed) {
            Nudge nudge = new Nudge();
            nudge.setId(UUID.randomUUID().toString());
            nudge.setUserId(userId);
            nudge.setDate(date);
            nudge.setKind(kind);
            nudge.setSubject(subject);
            nudge.setCreatedAt(Instant.now());
            nudgeRepository.save(nudge);
        }
        return get(date, userId);
    }

    @Transactional
    public NudgeResponse answer(LocalDate date, NudgeKind kind, String response, String userId) {
        if (response == null || response.isBlank() || response.length() > MAX_RESPONSE) {
            throw new IllegalArgumentException("A response of at most " + MAX_RESPONSE + " characters is required.");
        }
        Nudge nudge = nudgeRepository.findByUserIdAndDateAndKind(userId, date, kind)
                .orElseThrow(() -> new IllegalArgumentException("That nudge does not exist."));
        nudge.setResponse(response);
        nudgeRepository.save(nudge);
        return get(date, userId);
    }

    private boolean lastOnesIgnored(NudgePreference preference, NudgeKind kind, LocalDate date) {
        List<Nudge> last = nudgeRepository.findTop3ByUserIdAndKindAndDateBeforeAndCreatedAtAfterOrderByDateDesc(
                preference.getUserId(), kind, date, preference.getChangedAt());
        return last.size() == IGNORED_BEFORE_OFF && last.stream().allMatch(nudge -> nudge.getResponse() == null);
    }

    private NudgePreference preferenceOf(String userId) {
        return preferenceRepository.findById(userId).orElseGet(() -> {
            NudgePreference preference = new NudgePreference();
            preference.setUserId(userId);
            return preference;
        });
    }
}
