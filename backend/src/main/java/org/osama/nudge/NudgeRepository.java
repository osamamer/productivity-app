package org.osama.nudge;

import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

public interface NudgeRepository extends JpaRepository<Nudge, String> {
    List<Nudge> findAllByUserIdAndDateBetweenOrderByCreatedAtAsc(String userId, LocalDate from, LocalDate to);

    Optional<Nudge> findByUserIdAndDateAndKind(String userId, LocalDate date, NudgeKind kind);

    long countByUserIdAndDate(String userId, LocalDate date);

    List<Nudge> findTop3ByUserIdAndKindAndDateBeforeAndCreatedAtAfterOrderByDateDesc(
            String userId, NudgeKind kind, LocalDate date, Instant after);
}
