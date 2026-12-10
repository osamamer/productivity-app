import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { TASK_ROW_INSET } from '@/components/tasks/TaskRow';
import { useAppTheme } from '@/providers/ThemeProvider';

const TASK_TITLE_WIDTHS = ['62%', '48%', '70%', '40%'] as const;

function Bar({ width, height }: { width: number | `${number}%`; height: number }) {
  const { colors } = useAppTheme();
  return <View style={{ width, height, borderRadius: height / 2, backgroundColor: colors.border }} />;
}

/** Home's own shape, shown while the page gathers, so everything then appears at once and in place. */
export function HomeSkeleton({ snapshot, events }: { snapshot: boolean; events: boolean }) {
  const { colors } = useAppTheme();
  const opacity = useSharedValue(1);
  useEffect(() => { opacity.set(withRepeat(withTiming(0.45, { duration: 750 }), -1, true)); }, [opacity]);
  const pulse = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  return (
    <Reanimated.View accessible accessibilityLabel="Gathering your day" style={[styles.page, pulse]}>
      {snapshot && (
        <View style={styles.snapshot}>
          <Bar width={92} height={10} />
          <View style={styles.snapshotRow}>
            <View style={[styles.dot, { backgroundColor: colors.border }]} />
            <Bar width="46%" height={20} />
          </View>
        </View>
      )}
      <View style={styles.heading}>
        <Bar width={136} height={20} />
        <View style={[styles.button, { backgroundColor: colors.border }]} />
      </View>
      <View style={styles.list}>
        {TASK_TITLE_WIDTHS.map(width => (
          <View key={width} style={styles.row}>
            <View style={[styles.checkbox, { borderColor: colors.border }]} />
            <View style={styles.copy}>
              <Bar width={width} height={15} />
              <Bar width="24%" height={10} />
            </View>
          </View>
        ))}
      </View>
      {events && (
        <View style={styles.events}>
          <Bar width={132} height={20} />
          <Bar width="58%" height={14} />
        </View>
      )}
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  page: { gap: 16 },
  snapshot: { gap: 12, paddingVertical: 6 },
  snapshotRow: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 11, paddingLeft: TASK_ROW_INSET - 4 },
  dot: { width: 28, height: 28, borderRadius: 14 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  button: { width: 72, height: 36, borderRadius: 18 },
  list: { gap: 10 },
  row: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: TASK_ROW_INSET },
  checkbox: { width: 18, height: 18, borderRadius: 2, borderWidth: 2 },
  copy: { flex: 1, gap: 8 },
  events: { gap: 16, paddingTop: 4 },
});
