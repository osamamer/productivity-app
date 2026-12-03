import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { TimePicker } from '@/components/tasks/TaskScheduleField';
import { AppButton } from '@/components/ui/AppButton';
import { AppPopup } from '@/components/ui/AppPopup';
import { AppText } from '@/components/ui/AppText';
import { SilentPressable } from '@/components/ui/SilentPressable';
import { useAppTheme } from '@/providers/ThemeProvider';

function dateAt(time: string): Date {
  const [hours, minutes] = time.split(':').map(Number);
  const date = new Date();
  date.setHours(hours || 0, minutes || 0, 0, 0);
  return date;
}

function timeOf(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** Settings → Tasks: the time a task gets when it is given a day but no time. */
export function DefaultTaskTimeRow({ value, onChange }: { value: string; onChange: (time: string) => void }) {
  const { colors } = useAppTheme();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => dateAt(value));
  const done = () => {
    setOpen(false);
    onChange(timeOf(draft));
  };

  return (
    <>
      <AppText variant="label">Default task time</AppText>
      <SilentPressable
        accessibilityRole="button"
        accessibilityLabel={`Default task time: ${value}`}
        onPress={() => { setDraft(dateAt(value)); setOpen(true); }}
        style={({ pressed }) => [styles.field, { borderColor: colors.border, backgroundColor: colors.background }, pressed && { opacity: 0.72 }]}
      >
        <Ionicons name="time-outline" size={19} color={colors.accent} />
        <AppText variant="label" style={styles.grow}>{value}</AppText>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </SilentPressable>
      <AppText variant="caption" color="muted">The time a task gets when you give it a day but no time.</AppText>
      <AppPopup
        visible={open}
        title="Default task time"
        showIcon={false}
        onClose={() => setOpen(false)}
        dismissOnBackdrop={false}
        footer={(
          <View style={styles.actions}>
            <AppButton style={styles.action} variant="secondary" label="Cancel" onPress={() => setOpen(false)} />
            <AppButton style={styles.action} label="Done" onPress={done} />
          </View>
        )}
      >
        <TimePicker key={String(open)} value={draft} onChange={setDraft} />
      </AppPopup>
    </>
  );
}

const styles = StyleSheet.create({
  field: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 14, paddingHorizontal: 14 },
  grow: { flex: 1 },
  actions: { flexDirection: 'row', gap: 10 },
  action: { flex: 1 },
});
