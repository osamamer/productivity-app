import { PropsWithChildren, useEffect } from 'react';
import { DimensionValue, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Reanimated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { TASK_ROW_INSET } from '@/components/tasks/TaskRow';
import { useAppTheme } from '@/providers/ThemeProvider';

/**
 * Placeholders in the shape of a screen, shown only while it has nothing to show yet. A screen with a
 * cached copy shows that copy instead and refreshes behind it.
 */
export function SkeletonPulse({ label, style, children }: PropsWithChildren<{ label: string; style?: StyleProp<ViewStyle> }>) {
  const pulse = useSkeletonPulse();
  return (
    <Reanimated.View accessible accessibilityLabel={label} style={[styles.page, style, pulse]}>
      {children}
    </Reanimated.View>
  );
}

/** The breathing every placeholder shares; one per screen part, for parts drawn in many places at once. */
export function useSkeletonPulse(active = true) {
  const opacity = useSharedValue(1);
  useEffect(() => {
    if (!active) {
      cancelAnimation(opacity);
      opacity.set(1);
      return;
    }
    opacity.set(withRepeat(withTiming(0.45, { duration: 750 }), -1, true));
  }, [active, opacity]);
  return useAnimatedStyle(() => ({ opacity: opacity.get() }));
}

export function SkeletonBar({ width, height }: { width: DimensionValue; height: number }) {
  const { colors } = useAppTheme();
  return <View style={{ width, height, borderRadius: height / 2, backgroundColor: colors.border }} />;
}

export function SkeletonBlock({ width, height, radius = 10, style }: {
  width: DimensionValue;
  height: DimensionValue;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useAppTheme();
  return <View style={[{ width, height, borderRadius: radius, backgroundColor: colors.border }, style]} />;
}

const ROW_TITLE_WIDTHS = ['62%', '48%', '70%', '40%', '56%', '44%'] as const;

/** Rows shaped like task rows: a checkbox, a title and a caption. */
export function SkeletonTaskRows({ count = 4 }: { count?: number }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.list}>
      {Array.from({ length: count }, (_, index) => (
        <View key={index} style={styles.row}>
          <View style={[styles.checkbox, { borderColor: colors.border }]} />
          <View style={styles.copy}>
            <SkeletonBar width={ROW_TITLE_WIDTHS[index % ROW_TITLE_WIDTHS.length]} height={15} />
            <SkeletonBar width="24%" height={10} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Rows shaped like cards: a title and one or two lines below it. */
export function SkeletonCards({ count = 4, height = 76 }: { count?: number; height?: number }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.list}>
      {Array.from({ length: count }, (_, index) => (
        <View key={index} style={[styles.card, { minHeight: height, borderColor: colors.border, backgroundColor: colors.surface }]}>
          <SkeletonBar width={ROW_TITLE_WIDTHS[index % ROW_TITLE_WIDTHS.length]} height={15} />
          <SkeletonBar width="82%" height={10} />
          {height >= 90 && <SkeletonBar width="64%" height={10} />}
        </View>
      ))}
    </View>
  );
}

/** Lines of text: a heading, then body lines of varied length. */
export function SkeletonLines({ count = 5, heading = true }: { count?: number; heading?: boolean }) {
  return (
    <View style={styles.lines}>
      {heading && <SkeletonBar width="54%" height={22} />}
      {Array.from({ length: count }, (_, index) => (
        <SkeletonBar key={index} width={index === count - 1 ? '46%' : LINE_WIDTHS[index % LINE_WIDTHS.length]} height={12} />
      ))}
    </View>
  );
}

const LINE_WIDTHS = ['96%', '88%', '92%', '80%'] as const;

/** Rows with an icon on the left, like a list of apps, inside one card. */
export function SkeletonIconRows({ count = 6 }: { count?: number }) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.iconList, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      {Array.from({ length: count }, (_, index) => (
        <View key={index} style={[styles.iconRow, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}>
          <SkeletonBlock width={40} height={40} radius={11} />
          <View style={styles.copy}>
            <SkeletonBar width={ROW_TITLE_WIDTHS[index % ROW_TITLE_WIDTHS.length]} height={14} />
            <SkeletonBar width="36%" height={10} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** A section heading with an action button on its right. */
export function SkeletonHeading({ width = 136, action = true }: { width?: number; action?: boolean }) {
  return (
    <View style={styles.heading}>
      <SkeletonBar width={width} height={20} />
      {action && <SkeletonBlock width={72} height={36} radius={18} />}
    </View>
  );
}

/** A list screen: optional heading, then rows or cards. */
export function ListSkeleton({ label, heading = false, rows = 'tasks', count }: {
  label: string;
  heading?: boolean;
  rows?: 'tasks' | 'cards';
  count?: number;
}) {
  return (
    <SkeletonPulse label={label}>
      {heading && <SkeletonHeading />}
      {rows === 'tasks' ? <SkeletonTaskRows count={count} /> : <SkeletonCards count={count} />}
    </SkeletonPulse>
  );
}

const styles = StyleSheet.create({
  page: { gap: 16 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  list: { gap: 10 },
  lines: { gap: 12 },
  iconList: { borderRadius: 20, borderWidth: 1, overflow: 'hidden' },
  iconRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  row: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: TASK_ROW_INSET },
  checkbox: { width: 18, height: 18, borderRadius: 2, borderWidth: 2 },
  copy: { flex: 1, gap: 8 },
  card: { gap: 10, borderWidth: 1, borderRadius: 20, padding: 18, justifyContent: 'center' },
});
