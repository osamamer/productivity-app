package org.osama.nudge;

import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.Optional;

public interface MorningPickRepository extends JpaRepository<MorningPick, String> {
    Optional<MorningPick> findByUserIdAndDate(String userId, LocalDate date);
}
