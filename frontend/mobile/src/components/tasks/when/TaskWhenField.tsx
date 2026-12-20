import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppCheckbox } from '@/components/ui/AppCheckbox';
import { repeatSummary } from '../../../../../shared/repeatRule';
import {
  describeChange,
  endDateOf,
  reminderLabel,
  scheduleOf,
  whenDraftFromSchedule,
  type ChangeScope,
  type WhenChange,
  type WhenDraft,
} from '../../../../../shared/whenDraft';
import { localDate } from '@/lib/date';
import { useAppTheme } from '@/providers/ThemeProvider';
import { AppButton } from '../../ui/AppButton';
import { AppText } from '../../ui/AppText';
import { ChoiceChips } from '../../ui/ChoiceChips';
import { ModalSheet } from '../../ui/ModalSheet';
import { SilentPressable } from '../../ui/SilentPressable';
import { TaskReminderField } from '../TaskReminderField';
import { TaskScheduleField } from '../TaskScheduleField';
import { RepeatEditor } from './RepeatEditor';

type Tab = 'when' | 'repeat';

const SCOPES = [
  { value: 'occurrence' as const, label: 'This occurrence' },
  { value: 'all' as const, label: 'All occurrences' },
];

function dayOffset(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return localDate(date);
}

function shiftDay(dayKey: string, days: number): string {
  const date = new Date(`${dayKey}T12:00:00`);
  date.setDate(date.getDate() + days);
  return localDate(date);
}

/** "Fri 28 Nov, 09:00" for a day, or the range of a ranged task. */
export function scheduleLabel(draft: WhenDraft): string {
  if (!draft.date) return 'No date';
  const end = endDateOf(draft);
  if (end) return rangeLabel(draft.date, end);
  const date = new Date(`${draft.date}T12:00:00`);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  const day = new Intl.DateTimeFormat(undefined, {
    weekday: 'short', day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }),
  }).format(date);
  return `${day}, ${draft.time}`;
}

/** "Mon 7 – Thu 10 Dec" for a task that may be done on any day between two dates. */
export function rangeLabel(startKey: string, endKey: string): string {
  const format = (key: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(undefined, options).format(new Date(`${key}T12:00:00`));
  const sameMonth = startKey.slice(0, 7) === endKey.slice(0, 7);
  return `${format(startKey, sameMonth ? { weekday: 'short', day: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'short' })} – ${format(endKey, { weekday: 'short', day: 'numeric', month: 'short' })}`;
}

/**
 * One row that always stays the same height, with the date and time, the repeat and the reminder. Tapping it
 * opens a sheet with a Date and time tab and a Repeat tab; nothing is saved until Done.
 */
export function TaskWhenField({ value, repeating, canRepeat, showRepeatSubtasks, onSave }: {
  value: WhenDraft;
  /** An existing series: date, time and reminder changes ask "this occurrence or all". */
  repeating: boolean;
  canRepeat: boolean;
  showRepeatSubtasks: boolean;
  onSave: (change: WhenChange) => Promise<void>;
}) {
  const { colors } = useAppTheme();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('when');
  const [draft, setDraft] = useState(value);
  const [scheduleScope, setScheduleScope] = useState<ChangeScope>('occurrence');
  const [reminderScope, setReminderScope] = useState<ChangeScope>('occurrence');
  const [saving, setSaving] = useState(false);

  const change = describeChange(value, draft, { scheduleScope, reminderScope });
  const askScope = repeating && value.repeat.kind !== 'NONE';
  // A range is for one-off tasks; the reminder fires at the time on its first day.
  const canHaveRange = !repeating && draft.repeat.kind === 'NONE';
  const ranged = canHaveRange && Boolean(draft.date) && draft.endDate !== '';
  const update = (changes: Partial<WhenDraft>) => setDraft(previous => {
    const next = { ...previous, ...changes };
    return next.date ? next : { ...next, reminderMinutesBefore: null };
  });

  function openSheet() {
    setDraft(value);
    setTab('when');
    setScheduleScope('occurrence');
    setReminderScope('occurrence');
    setOpen(true);
  }

  async function save() {
    if (!change.scheduleChanged && !change.reminderChanged && !change.repeatChanged) {
      setOpen(false);
      return;
    }
    setSaving(true);
    try {
      await onSave(change);
      setOpen(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <SilentPressable
        accessibilityRole="button"
        accessibilityLabel={`When: ${scheduleLabel(value)}, ${repeatSummary(value.repeat)}, ${reminderLabel(value.reminderMinutesBefore)}`}
        onPress={openSheet}
        style={({ pressed }) => [styles.row, { borderColor: colors.border, backgroundColor: colors.background }, pressed && styles.pressed]}>
        <FittedWhenSummary value={value} canRepeat={canRepeat} />
      </SilentPressable>

      <ModalSheet
        visible={open}
        title="When"
        onClose={() => setOpen(false)}
        footer={<AppButton label="Done" loading={saving} disabled={(draft.repeat.kind !== 'NONE' && !draft.date) || (ranged && !endDateOf(draft))} onPress={() => void save()} />}>
        <View style={[styles.tabs, { borderBottomColor: colors.border }]}>
          {(['when', 'repeat'] as const).filter(item => item === 'when' || canRepeat).map(item => (
            <SilentPressable
              key={item}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === item }}
              onPress={() => setTab(item)}
              style={[styles.tab, tab === item && { borderBottomColor: colors.text }]}>
              <AppText variant="label" color={tab === item ? 'default' : 'muted'}>{item === 'when' ? 'Date and time' : 'Repeat'}</AppText>
            </SilentPressable>
          ))}
        </View>
        {tab === 'when' ? (
          <View style={styles.tabBody}>
            <ChoiceChips
              value={draft.date === dayOffset(0) ? 'today' : draft.date === dayOffset(1) ? 'tomorrow' : draft.date === dayOffset(7) ? 'week' : draft.date ? 'other' : 'none'}
              onChange={choice => {
                if (choice === 'none') update({ date: '', endDate: '' });
                else if (choice !== 'other') update({ date: dayOffset(choice === 'today' ? 0 : choice === 'tomorrow' ? 1 : 7), endDate: '' });
              }}
              options={[
                { value: 'today' as const, label: 'Today' },
                { value: 'tomorrow' as const, label: 'Tomorrow' },
                { value: 'week' as const, label: 'Next week' },
                ...(draft.repeat.kind === 'NONE' ? [{ value: 'none' as const, label: 'No date' }] : []),
              ]} />
            {canHaveRange && !!draft.date && (
              <ChoiceChips
                value={ranged ? 'range' : 'day'}
                onChange={mode => update({ endDate: mode === 'range' ? shiftDay(draft.date, 2) : '' })}
                options={[{ value: 'day' as const, label: 'On a day' }, { value: 'range' as const, label: 'Any day between' }]} />
            )}
            <TaskScheduleField
              label={ranged ? 'From' : 'Date and time'}
              value={scheduleOf(draft)}
              onChange={next => {
                const parsed = whenDraftFromSchedule(next, draft.reminderMinutesBefore, draft.repeat, draft.repeatSubtasks);
                update({ date: parsed.date, time: parsed.time });
              }} />
            {ranged && (
              <TaskScheduleField
                label="Until"
                dateOnly
                value={draft.endDate ? `${draft.endDate}T12:00:00` : ''}
                onChange={next => update({ endDate: next.slice(0, 10) })} />
            )}
            {ranged && !endDateOf(draft) && <AppText variant="caption" color="danger">Pick a day after the first</AppText>}
            {askScope && change.scheduleChanged && !!draft.date && (
              <ScopeChoice label="Apply the new date and time to" value={scheduleScope} onChange={setScheduleScope} />
            )}
            <TaskReminderField
              value={draft.reminderMinutesBefore}
              scheduledDateTime={scheduleOf(draft) || null}
              onChange={reminderMinutesBefore => update({ reminderMinutesBefore })} />
            {askScope && change.reminderChanged && (
              <ScopeChoice label="Apply the new reminder to" value={reminderScope} onChange={setReminderScope} />
            )}
          </View>
        ) : (
          <View style={styles.tabBody}>
            <RepeatEditor value={draft.repeat} startDate={draft.date} onChange={repeat => update({ repeat })}>
              {showRepeatSubtasks && (
                <View style={styles.switchRow}>
                  <AppText variant="label" style={styles.shrink}>Repeat subtasks with each occurrence</AppText>
                  <AppCheckbox accessibilityLabel="Repeat subtasks with each occurrence" value={draft.repeatSubtasks} onValueChange={repeatSubtasks => update({ repeatSubtasks })} />
                </View>
              )}
            </RepeatEditor>
            {askScope && change.repeatChanged && (
              <AppText variant="caption" color="muted">Repeat changes apply to every upcoming occurrence.</AppText>
            )}
          </View>
        )}
      </ModalSheet>
    </>
  );
}

/**
 * The row's three fields, shrunk together just enough that none is ever cut off. A hidden copy at
 * normal size gives their natural width, which also covers the phone's own font size setting.
 */
function FittedWhenSummary({ value, canRepeat }: { value: WhenDraft; canRepeat: boolean }) {
  const [available, setAvailable] = useState(0);
  const [natural, setNatural] = useState(0);
  const scale = available > 0 && natural > available ? available / natural : 1;
  return (
    <View style={styles.summary} onLayout={event => setAvailable(event.nativeEvent.layout.width)}>
      <View style={styles.measure} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={styles.measured} onLayout={event => setNatural(Math.ceil(event.nativeEvent.layout.width) + 2)}>
          <WhenSummary value={value} canRepeat={canRepeat} scale={1} />
        </View>
      </View>
      <WhenSummary value={value} canRepeat={canRepeat} scale={scale} grow />
    </View>
  );
}

function WhenSummary({ value, canRepeat, scale, grow = false }: { value: WhenDraft; canRepeat: boolean; scale: number; grow?: boolean }) {
  const { colors } = useAppTheme();
  const repeats = canRepeat && value.repeat.kind !== 'NONE';
  const muted = colors.textMuted;
  const segment = [styles.segment, { gap: 6 * scale, paddingHorizontal: 10 * scale }];
  const text = { fontSize: 14 * scale };
  return (
    <>
      <View style={segment}>
        <Ionicons name="calendar-outline" size={17 * scale} color={muted} />
        <AppText variant="label" numberOfLines={1} style={text} color={value.date ? 'default' : 'muted'}>{scheduleLabel(value)}</AppText>
      </View>
      {canRepeat && (
        <View style={[segment, grow && styles.growSegment, { borderLeftColor: colors.border }]}>
          <Ionicons name="repeat" size={17 * scale} color={muted} />
          <AppText variant="label" numberOfLines={1} style={text} color={repeats ? 'default' : 'muted'}>
            {repeatSummary(value.repeat, true)}
          </AppText>
        </View>
      )}
      <View style={[segment, { borderLeftColor: colors.border }, grow && !canRepeat && styles.growSegment]}>
        <Ionicons name="notifications-outline" size={17 * scale} color={value.reminderMinutesBefore === null ? muted : colors.accent} />
        {!repeats && value.reminderMinutesBefore !== null && (
          <AppText variant="label" numberOfLines={1} style={text}>{reminderLabel(value.reminderMinutesBefore, true)}</AppText>
        )}
      </View>
    </>
  );
}

export function ScopeChoice({ label, value, onChange }: { label: string; value: ChangeScope; onChange: (value: ChangeScope) => void }) {
  return (
    <View style={styles.scope}>
      <AppText variant="caption" color="muted">{label}</AppText>
      <ChoiceChips value={value} onChange={onChange} options={SCOPES} fillSelected />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { height: 44, borderWidth: 1, borderRadius: 12, flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
  segment: { flexDirection: 'row', alignItems: 'center', height: '100%', borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: 'transparent' },
  growSegment: { flexGrow: 1 },
  summary: { flex: 1, height: '100%', flexDirection: 'row', alignItems: 'center' },
  // Wider than any content, so the copy inside is never squeezed.
  measure: { position: 'absolute', left: 0, top: 0, width: 2000, height: '100%', opacity: 0, flexDirection: 'row' },
  measured: { flexDirection: 'row' },
  shrink: { flexShrink: 1 },
  pressed: { opacity: 0.7 },
  tabs: { flexDirection: 'row', gap: 6, borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { paddingVertical: 10, paddingHorizontal: 8, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabBody: { gap: 16, paddingTop: 14 },
  scope: { gap: 6 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
});
