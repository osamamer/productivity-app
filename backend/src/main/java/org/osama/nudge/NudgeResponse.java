package org.osama.nudge;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/** Everything a client needs to decide whether to nudge on {@code date}. */
public record NudgeResponse(LocalDate date, NudgePreferenceDto preference, MorningDto morning,
                            List<NudgeDto> recent, List<PostponedTaskDto> postponedTasks) {

    /** {@code taskId} is null when the person chose nothing; the whole record is null when not asked yet. */
    public record MorningDto(String taskId) {
    }

    public record NudgeDto(LocalDate date, NudgeKind kind, String subject, String response, Instant createdAt) {
        static NudgeDto from(Nudge nudge) {
            return new NudgeDto(nudge.getDate(), nudge.getKind(), nudge.getSubject(), nudge.getResponse(),
                    nudge.getCreatedAt());
        }
    }

    public record PostponedTaskDto(String taskId, String name, int times) {
    }
}
