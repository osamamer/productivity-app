package org.osama.alarm;

import org.springframework.data.jpa.repository.JpaRepository;

public interface AlarmPreferenceRepository extends JpaRepository<AlarmPreference, String> {
}
