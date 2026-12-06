package org.osama;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.osama.stat.StatDefinition;
import org.osama.stat.StatService;
import org.osama.stat.StatType;
import org.osama.user.User;
import org.osama.user.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class StatArchiveTest {
    private static final String TEST_USER_ID = "stat-archive-test-user";

    @Autowired private StatService statService;
    @Autowired private UserRepository userRepository;

    @BeforeEach
    void setUp() {
        userRepository.save(User.builder()
                .id(TEST_USER_ID)
                .email("stat-archive@test.com")
                .firstName("Stat")
                .lastName("Archive")
                .username("statarchive")
                .active(true)
                .build());
    }

    @Test
    void anArchivedStatKeepsItsHistoryAndCanComeBack() {
        StatDefinition reading = statService.createDefinition("Reading", null, StatType.NUMBER, null, null, TEST_USER_ID);
        LocalDate day = LocalDate.of(2026, 11, 1);
        statService.recordEntry(reading.getId(), day, 30, TEST_USER_ID);

        assertThat(statService.updateArchived(reading.getId(), true, TEST_USER_ID).isArchived()).isTrue();
        assertThat(statService.getDefinitions(TEST_USER_ID))
                .filteredOn(definition -> definition.getId().equals(reading.getId()))
                .singleElement()
                .satisfies(definition -> assertThat(definition.isArchived()).isTrue());
        assertThat(statService.getEntries(reading.getId(), day, day, TEST_USER_ID)).hasSize(1);

        assertThat(statService.updateArchived(reading.getId(), false, TEST_USER_ID).isArchived()).isFalse();
    }

    @Test
    void newStatsAreNotArchived() {
        StatDefinition walking = statService.createDefinition("Walking", null, StatType.BOOLEAN, null, null, TEST_USER_ID);
        assertThat(walking.isArchived()).isFalse();
    }
}
