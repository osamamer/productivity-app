import { Ionicons } from '@expo/vector-icons';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Reanimated from 'react-native-reanimated';

import { localDate } from '@/lib/date';
import { useAppTheme } from '@/providers/ThemeProvider';
import { APP_FONT_SEMIBOLD, AppText } from '../ui/AppText';
import { SilentPressable } from '../ui/SilentPressable';
import { SkeletonBlock, useSkeletonPulse } from '../ui/Skeleton';
import { todayTint, type CalendarGridItem } from './MonthCalendarGrid';

interface WeekCalendarGridProps {
  weekStart: Date;
  itemsByDate: Map<string, CalendarGridItem[]>;
  loading?: boolean;
  onWeekChange: (offset: number) => void;
  onToday: () => void;
  onDayPress: (date: string, items: CalendarGridItem[]) => void;
  onItemPress: (item: CalendarGridItem) => void;
}

function weekDays(start: Date): Date[] {
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(start);
    day.setDate(start.getDate() + index);
    return day;
  });
}

function weekLabel(start: Date): string {
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  const startLabel = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(start);
  const endLabel = new Intl.DateTimeFormat(undefined, sameMonth
    ? { day: 'numeric', year: 'numeric' }
    : { month: 'short', day: 'numeric', year: 'numeric' }).format(end);
  return `${startLabel} – ${endLabel}`;
}

function dayLabel(day: Date): string {
  return new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' }).format(day);
}

function weekdayLabel(day: Date): string {
  return new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(day).toUpperCase();
}

function itemLabel(item: CalendarGridItem): string {
  const prefix = item.kind === 'taskGroup' ? 'Group' : item.kind === 'task' ? 'Task' : item.kind === 'stat' ? 'Stat' : 'Event';
  const status = item.eventStatus ? `, ${item.eventStatus.toLowerCase()}` : '';
  return `${prefix}: ${item.title}${item.timeLabel ? ` at ${item.timeLabel}` : ''}${status}`;
}

export function CalendarAgendaItem({ item, onPress }: { item: CalendarGridItem; onPress: () => void }) {
  const { colors } = useAppTheme();
  const accent = item.color ?? colors.accent;
  const foreground = item.textColor ?? colors.text;

  return (
    <SilentPressable
      accessibilityRole="button"
      accessibilityLabel={itemLabel(item)}
      onPress={onPress}
      style={({ pressed }) => [
        styles.item,
        {
          backgroundColor: item.kind === 'calendarEvent' ? accent : item.kind === 'task' ? 'transparent' : `${accent}20`,
          borderColor: item.kind === 'calendarEvent' ? accent : item.kind === 'task' ? colors.border : `${accent}70`,
          borderLeftWidth: item.calendarColor && item.kind !== 'calendarEvent' ? 3 : 1,
          borderLeftColor: item.calendarColor ?? (item.kind === 'calendarEvent' ? accent : item.kind === 'task' ? colors.border : `${accent}70`),
          borderTopLeftRadius: item.calendarColor && item.kind !== 'calendarEvent' ? 0 : undefined,
          borderBottomLeftRadius: item.calendarColor && item.kind !== 'calendarEvent' ? 0 : undefined,
          borderStyle: item.eventStatus === 'TENTATIVE' ? 'dashed' : 'solid',
          opacity: item.eventStatus === 'CANCELLED' ? 0.65 : 1,
        },
        pressed && styles.pressed,
      ]}>
      {item.completed
        ? <Ionicons name="checkmark" size={13} color={colors.success} />
        : item.kind !== 'task' && <View style={[styles.itemDot, { backgroundColor: accent }]} />}
      <AppText
        variant="body"
        numberOfLines={2}
        style={[styles.itemText, { color: item.kind === 'calendarEvent' ? foreground : colors.text }, item.eventStatus === 'CANCELLED' && styles.cancelledText]}>
        {item.title}
      </AppText>
      {item.timeLabel && <AppText variant="caption" color="muted" style={styles.itemTime}>{item.timeLabel}</AppText>}
    </SilentPressable>
  );
}

export function WeekCalendarGrid({
  weekStart,
  itemsByDate,
  loading = false,
  onWeekChange,
  onToday,
  onDayPress,
  onItemPress,
}: WeekCalendarGridProps) {
  const { colors } = useAppTheme();
  const days = useMemo(() => weekDays(weekStart), [weekStart]);
  const today = localDate();
  const pulse = useSkeletonPulse(loading);

  return (
    <View style={styles.container}>
      <View style={styles.toolbar}>
        <AppText variant="heading" style={styles.title}>{weekLabel(weekStart)}</AppText>
        <View style={styles.navigation}>
          <SilentPressable accessibilityRole="button" accessibilityLabel="Previous week" hitSlop={8} onPress={() => onWeekChange(-1)} style={styles.navButton}>
            <Ionicons name="chevron-back" size={19} color={colors.textMuted} />
          </SilentPressable>
          <SilentPressable accessibilityRole="button" accessibilityLabel="Go to today" onPress={onToday} style={[styles.todayButton, { borderColor: colors.accent }]}>
            <AppText variant="caption" color="accent">Today</AppText>
          </SilentPressable>
          <SilentPressable accessibilityRole="button" accessibilityLabel="Next week" hitSlop={8} onPress={() => onWeekChange(1)} style={styles.navButton}>
            <Ionicons name="chevron-forward" size={19} color={colors.textMuted} />
          </SilentPressable>
        </View>
      </View>

      <View style={styles.days}>
        {days.map((day, index) => {
          const key = localDate(day);
          const items = itemsByDate.get(key) ?? [];
          const isToday = key === today;
          const isPast = key < today;
          return (
            <SilentPressable
              key={key}
              accessibilityRole="button"
              accessibilityLabel={`${dayLabel(day)}${isToday ? ', today' : ''}${items.length ? `, ${items.length} items` : ''}`}
              onPress={() => onDayPress(key, items)}
              style={({ pressed }) => [
                styles.day,
                index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
                isToday && [styles.today, { backgroundColor: todayTint(colors.accent), borderTopColor: 'transparent' }],
                pressed && styles.pressed,
              ]}>
              <View style={styles.dateColumn}>
                <AppText variant="label" style={[styles.weekday, { color: isToday ? colors.accent : colors.textMuted }]}>
                  {weekdayLabel(day)}
                </AppText>
                <View style={[styles.dateCircle, isToday && { backgroundColor: colors.accent }]}>
                  <AppText
                    variant="body"
                    style={[styles.dateNumber, { color: isToday ? colors.onAccent : isPast ? colors.textMuted : colors.text }, isToday && styles.todayNumber]}>
                    {day.getDate()}
                  </AppText>
                </View>
              </View>
              {loading ? (
                <Reanimated.View style={[styles.items, pulse]}>
                  {Array.from({ length: [2, 1, 1, 2, 1, 0, 1][index] }, (_, placeholder) => (
                    <SkeletonBlock key={placeholder} width={placeholder === 0 ? '100%' : '64%'} height={36} radius={7} />
                  ))}
                </Reanimated.View>
              ) : (
                <View style={styles.items}>
                  {items.length > 0
                    ? items.map(item => <CalendarAgendaItem key={item.id} item={item} onPress={() => onItemPress(item)} />)
                    : <AppText variant="caption" color="muted" style={styles.free}>Free</AppText>}
                </View>
              )}
            </SilentPressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: 10 },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { flex: 1 },
  navigation: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  navButton: { width: 32, height: 36, alignItems: 'center', justifyContent: 'center' },
  todayButton: { minHeight: 32, borderRadius: 10, justifyContent: 'center', paddingHorizontal: 9 },
  days: { gap: 0 },
  day: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 10, paddingHorizontal: 8 },
  today: { borderRadius: 12 },
  dateColumn: { width: 40, alignItems: 'center', gap: 2 },
  weekday: { fontSize: 11, lineHeight: 14, letterSpacing: 0.8 },
  dateCircle: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  dateNumber: { fontSize: 17, lineHeight: 22 },
  todayNumber: { fontFamily: APP_FONT_SEMIBOLD },
  free: { paddingTop: 16 },
  items: { flex: 1, minWidth: 0, gap: 6, paddingTop: 4 },
  item: { minHeight: 36, borderRadius: 7, borderWidth: 1, paddingHorizontal: 7, paddingVertical: 5, flexDirection: 'row', alignItems: 'center', gap: 5, overflow: 'hidden' },
  itemDot: { width: 6, height: 6, borderRadius: 3, flexShrink: 0 },
  itemText: { flex: 1, minWidth: 0 },
  itemTime: { flexShrink: 0 },
  cancelledText: { textDecorationLine: 'line-through' },
  pressed: { opacity: 0.7 },
});
