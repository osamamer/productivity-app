package org.osama.evening;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface EveningPreferenceRepository extends JpaRepository<EveningPreference, String> {
    List<EveningPreference> findAllByEnabledTrue();
}
