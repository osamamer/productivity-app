import { StyleSheet, View } from 'react-native';

import { TASK_ROW_INSET } from '@/components/tasks/TaskRow';
import { SkeletonBar, SkeletonBlock, SkeletonHeading, SkeletonPulse, SkeletonTaskRows } from '@/components/ui/Skeleton';

/** Home's own shape, shown while the tasks gather, so they then appear in place. */
export function HomeSkeleton({ snapshot, events }: { snapshot: boolean; events: boolean }) {
  return (
    <SkeletonPulse label="Gathering your day">
      {snapshot && <SnapshotShape />}
      <SkeletonHeading />
      <SkeletonTaskRows />
      {events && <EventsShape />}
    </SkeletonPulse>
  );
}

/** Stands in for "Today at a glance" until the latest check-in arrives. */
export function HomeSnapshotSkeleton() {
  return <SkeletonPulse label="Loading today at a glance"><SnapshotShape /></SkeletonPulse>;
}

/** Stands in for the event rows until the calendar arrives. */
export function HomeEventRowsSkeleton() {
  return (
    <SkeletonPulse label="Loading events" style={styles.eventRows}>
      <SkeletonBar width="58%" height={14} />
      <SkeletonBar width="42%" height={14} />
    </SkeletonPulse>
  );
}

function SnapshotShape() {
  return (
    <View style={styles.snapshot}>
      <SkeletonBar width={92} height={10} />
      <View style={styles.snapshotRow}>
        <SkeletonBlock width={28} height={28} radius={14} />
        <SkeletonBar width="46%" height={20} />
      </View>
    </View>
  );
}

function EventsShape() {
  return (
    <View style={styles.events}>
      <SkeletonBar width={132} height={20} />
      <SkeletonBar width="58%" height={14} />
    </View>
  );
}

const styles = StyleSheet.create({
  snapshot: { gap: 12, paddingVertical: 6 },
  snapshotRow: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 11, paddingLeft: TASK_ROW_INSET - 4 },
  events: { gap: 16, paddingTop: 4 },
  eventRows: { gap: 12 },
});
