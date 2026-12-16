package org.osama.alarm;

import lombok.extern.slf4j.Slf4j;
import org.osama.reminder.ReminderRepository;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import java.util.regex.Pattern;

/** Records alarms that must not ring again, so every device drops them on its next sync. */
@Service
@Slf4j
public class AlarmHandledService {
    private static final Pattern KEY = Pattern.compile("^(alarm|escalation):(task|event):[^:\\s]{1,80}:-?\\d{1,12}$"
            + "|^(wake|bedtime):\\d{4}-\\d{2}-\\d{2}$");
    private static final Duration KEEP = Duration.ofDays(30);

    private final AlarmHandledRepository handled;
    private final ReminderRepository reminders;

    public AlarmHandledService(AlarmHandledRepository handled, ReminderRepository reminders) {
        this.handled = handled;
        this.reminders = reminders;
    }

    static boolean isValidKey(String key) {
        return key != null && KEY.matcher(key).matches();
    }

    @Transactional
    public void record(String key, AlarmHandledAction action, String userId) {
        if (!isValidKey(key)) throw new IllegalArgumentException("Unknown alarm.");
        if (action == null) throw new IllegalArgumentException("Say what happened to the alarm.");
        if (handled.existsByUserIdAndAlarmKey(userId, key)) return;
        AlarmHandled row = new AlarmHandled();
        row.setId(UUID.randomUUID().toString());
        row.setUserId(userId);
        row.setAlarmKey(key);
        row.setAction(action);
        row.setHandledAt(Instant.now());
        handled.save(row);
        log.info("Alarm handled: userId={} key={} action={}", userId, key, action);
    }

    /** Undoes "skip next", so the alarm rings after all. Dismissals stay. */
    @Transactional
    public void unskip(String key, String userId) {
        handled.findAllByUserIdAndAlarmKey(userId, key).stream()
                .filter(row -> row.getAction() == AlarmHandledAction.SKIPPED)
                .forEach(handled::delete);
    }

    /** The notification `notificationId` was opened, so the alarm its reminder would escalate to stays quiet. */
    @Transactional
    public void reminderOpened(String notificationId, String userId) {
        reminders.findIncludingReplaced(notificationId, userId)
                .flatMap(UpcomingAlarmPlanner::sourceKeyOf)
                .ifPresent(sourceKey -> record(UpcomingAlarmPlanner.escalationKey(sourceKey), AlarmHandledAction.OPENED, userId));
    }

    @Scheduled(cron = "0 17 4 * * *")
    @Transactional
    public void forgetOld() {
        int removed = handled.deleteOlderThan(Instant.now().minus(KEEP));
        if (removed > 0) log.info("Old handled alarms forgotten: count={}", removed);
    }
}
