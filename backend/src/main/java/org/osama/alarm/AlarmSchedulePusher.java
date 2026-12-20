package org.osama.alarm;

import lombok.extern.slf4j.Slf4j;
import org.osama.reminder.ExpoPushNotificationService;
import org.osama.reminder.MobilePushTokenRepository;
import org.osama.user.User;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

/**
 * Keeps every registered phone's alarm schedule current without the app being opened: whenever what will ring
 * changes, by any route (a task moved, an alarm dismissed elsewhere, a setting saved), all of the account's
 * phones get the new schedule as a silent push.
 * <p>
 * What was last sent is remembered in memory only, for a single server: after a restart each phone gets its
 * schedule once more, which changes nothing on it.
 */
@Service
@Slf4j
public class AlarmSchedulePusher {
    // Pushes can be lost, so an unchanged schedule is repeated this often.
    private static final Duration REPEAT = Duration.ofHours(12);
    private static final Duration RETRY = Duration.ofMinutes(5);

    private record Sent(AlarmPushPayload payload, Instant at, boolean accepted) {
    }

    private final MobilePushTokenRepository tokens;
    private final UpcomingAlarmPlanner planner;
    private final ExpoPushNotificationService push;
    private final Map<String, Sent> sent = new ConcurrentHashMap<>();

    public AlarmSchedulePusher(MobilePushTokenRepository tokens, UpcomingAlarmPlanner planner,
                               ExpoPushNotificationService push) {
        this.tokens = tokens;
        this.planner = planner;
        this.push = push;
    }

    @Scheduled(initialDelayString = "${app.alarms.push-delay-ms:15000}",
            fixedDelayString = "${app.alarms.push-delay-ms:15000}")
    public void pushChangedSchedules() {
        if (!push.isEnabled()) return;
        List<User> users = tokens.findUsersWithTokens();
        sent.keySet().retainAll(users.stream().map(User::getId).collect(Collectors.toSet()));
        for (User user : users) {
            try {
                pushIfChanged(user, Instant.now());
            } catch (RuntimeException e) {
                log.error("Could not push the alarm schedule: userId={} error={}", user.getId(), e.getMessage(), e);
            }
        }
    }

    void pushIfChanged(User user, Instant now) {
        // The phone compares this with who is signed in, so a late push never rings on another account.
        String owner = user.getKeycloakId();
        if (owner == null || owner.isBlank()) return;
        AlarmPushPayload payload = AlarmPushPayload.of(planner.upcoming(user.getId(), now, UpcomingAlarmPlanner.MAX_DAYS));
        Sent last = sent.get(user.getId());
        if (last != null) {
            Duration wait = last.accepted() ? REPEAT : RETRY;
            boolean due = !last.at().plus(wait).isAfter(now);
            if (!due && last.payload().stillCovers(payload, now)) return;
        }
        boolean accepted = push.sendSilently(user.getId(), payload.data(owner, now));
        sent.put(user.getId(), new Sent(payload, now, accepted));
        log.info("Alarm schedule pushed: userId={} alarms={} accepted={}", user.getId(), payload.alarms().size(), accepted);
    }
}
