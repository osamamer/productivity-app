package org.osama.event;

import liquibase.Contexts;
import liquibase.LabelExpression;
import liquibase.Liquibase;
import liquibase.database.DatabaseFactory;
import liquibase.database.jvm.JdbcConnection;
import liquibase.resource.ClassLoaderResourceAccessor;
import org.junit.jupiter.api.Test;

import java.sql.Connection;
import java.sql.DriverManager;

import static org.assertj.core.api.Assertions.assertThat;

class EventOccurrenceReminderMigrationTest {

    @Test
    void existingEventsKeepTheReminderTheyHadAsTheirSeriesReminder() throws Exception {
        try (Connection connection = DriverManager.getConnection(
                "jdbc:h2:mem:event-occurrence-reminders;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")) {
            var statement = connection.createStatement();
            statement.execute("CREATE TABLE calendar_event (event_id VARCHAR(255) PRIMARY KEY)");
            statement.execute("""
                    CREATE TABLE reminder (
                        event_id VARCHAR(255), minutes_before INTEGER NOT NULL, soft_deleted BOOLEAN NOT NULL
                    )
                    """);
            statement.execute("INSERT INTO calendar_event VALUES ('reminded'), ('silent')");
            statement.execute("INSERT INTO reminder VALUES ('reminded', 15, FALSE), ('reminded', 60, TRUE)");

            var database = DatabaseFactory.getInstance()
                    .findCorrectDatabaseImplementation(new JdbcConnection(connection));
            new Liquibase("db/changelog/changes/110-event-occurrence-reminders.yaml",
                    new ClassLoaderResourceAccessor(), database)
                    .update(new Contexts(), new LabelExpression());

            try (var result = connection.createStatement().executeQuery(
                    "SELECT reminder_minutes_before FROM calendar_event ORDER BY event_id")) {
                assertThat(result.next()).isTrue();
                assertThat(result.getObject(1)).isEqualTo(15);
                assertThat(result.next()).isTrue();
                assertThat(result.getObject(1)).isNull();
            }

            // Databases that already ran the original migration keep their previous checksum.
            statement.execute("UPDATE DATABASECHANGELOG SET MD5SUM = '9:00000000000000000000000000000000' "
                    + "WHERE ID = '110-event-occurrence-reminders'");
            new Liquibase("db/changelog/changes/110-event-occurrence-reminders.yaml",
                    new ClassLoaderResourceAccessor(), database)
                    .update(new Contexts(), new LabelExpression());
        }
    }
}
