package org.osama.nudge;

import org.springframework.data.jpa.repository.JpaRepository;

public interface NudgePreferenceRepository extends JpaRepository<NudgePreference, String> {
}
