package org.osama.evening;

import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.Optional;

public interface EveningRepository extends JpaRepository<Evening, String> {
    Optional<Evening> findByUserIdAndDate(String userId, LocalDate date);
}
