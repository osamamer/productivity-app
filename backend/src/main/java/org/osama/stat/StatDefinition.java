package org.osama.stat;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.osama.user.User;

import java.util.List;

@Data
@NoArgsConstructor
@org.hibernate.annotations.SQLDelete(sql = "UPDATE stat_definition SET soft_deleted = true WHERE id = ?")
@org.hibernate.annotations.Where(clause = "soft_deleted = false")
@Entity
@JsonIgnoreProperties({"hibernateLazyInitializer", "handler"})
public class StatDefinition {

    @Column(name = "soft_deleted", nullable = false)
    private boolean softDeleted;

    @Id
    @Column(nullable = false)
    private String id;

    @Column(nullable = false)
    private String name;

    @Column
    private String description;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private StatType type;

    @Convert(converter = StatTypeListConverter.class)
    @Column(name = "additional_input_types", nullable = false, columnDefinition = "TEXT")
    private List<StatType> additionalInputTypes = List.of();

    @Column(length = 32)
    private String unit;

    // Null is treated as NEUTRAL so existing definitions remain unchanged.
    @Enumerated(EnumType.STRING)
    @Column
    private StatMorality morality;

    // Only meaningful when type == RANGE; null for NUMBER, BOOLEAN, TIME, and DURATION.
    @Column
    private Double minValue;

    @Column
    private Double maxValue;

    // Only meaningful for GOOD/BAD NUMBER, RANGE, and DURATION stats.
    @Column(name = "good_threshold")
    private Double goodThreshold;

    @Column(name = "include_unlogged_days_as_zero", nullable = false)
    private boolean includeUnloggedDaysAsZero;

    @Column(name = "system_key")
    private String systemKey;

    @Column(name = "recurring_task_series_id")
    private String recurringTaskSeriesId;

    @Column(name = "show_on_stats_page", nullable = false)
    private boolean showOnStatsPage;

    @Column(nullable = false)
    private boolean secret;

    // Archived stats keep their entries but leave the lists where stats are logged.
    @Column(nullable = false)
    private boolean archived;

    // Legacy mirror of the first linked task name. New code uses focusTaskNames.
    @Column(name = "focus_task_name")
    private String focusTaskName;

    @Transient
    private List<String> focusTaskNames = List.of();

    @Column(name = "display_order", nullable = false)
    private Integer displayOrder;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(name = "user_id", insertable = false, updatable = false)
    private String userId;

    @JsonIgnore
    @lombok.ToString.Exclude
    @lombok.EqualsAndHashCode.Exclude
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "parent_definition_id")
    private StatDefinition parentDefinition;

    @Column(name = "parent_definition_id", insertable = false, updatable = false)
    private String parentDefinitionId;

    public void setParentDefinition(StatDefinition parentDefinition) {
        this.parentDefinition = parentDefinition;
        this.parentDefinitionId = parentDefinition == null ? null : parentDefinition.getId();
    }
}
