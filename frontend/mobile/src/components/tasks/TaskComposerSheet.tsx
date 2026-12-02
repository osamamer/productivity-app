import { useEffect, useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppInput } from '@/components/ui/AppInput';
import { AppPopup } from '@/components/ui/AppPopup';
import { AppText } from '@/components/ui/AppText';
import { ChoiceChips } from '@/components/ui/ChoiceChips';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { localDateTime } from '@/lib/date';
import { reportError } from '@/lib/errors';
import { TASK_PRIORITY_OPTIONS } from '@/lib/taskPriority';
import { api } from '@/services/api';
import type { Calendar, Task } from '@/types/models';
import { CalendarDestinationField } from '@/components/calendar/CalendarControls';
import { dateFromScheduleValue, TaskDateTimePicker } from './TaskScheduleField';
import { TaskReminderField } from './TaskReminderField';

type Schedule = 'none' | 'today' | 'tomorrow' | 'custom';

// New tasks take the current time of day, as on the web. Today is the calendar date even before the
// day-end hour; such a task shows in Today only if it falls before that hour.
function atCurrentTime(date: Date): string {
  const now = new Date();
  date.setHours(now.getHours(), now.getMinutes(), 0, 0);
  return localDateTime(date);
}

function scheduledDate(choice: Exclude<Schedule, 'custom'>): string {
  const date = new Date();
  if (choice === 'tomorrow') date.setDate(date.getDate() + 1);
  return atCurrentTime(date);
}

function customDateTime(initialDate?: string): string {
  if (!initialDate) return '';
  const date = new Date(`${initialDate}T12:00:00`);
  return Number.isNaN(date.getTime()) ? '' : atCurrentTime(date);
}

export function TaskComposerSheet({ visible, onClose, onCreated, initialDate, defaultSchedule = 'none', calendarOptions = [], initialCalendarId }: {
  visible: boolean;
  onClose: () => void;
  onCreated: (task: Task) => void | Promise<void>;
  initialDate?: string;
  // Used when there is no initialDate; Home adds tasks for today.
  defaultSchedule?: Exclude<Schedule, 'custom'>;
  calendarOptions?: Calendar[];
  initialCalendarId?: string;
}) {
  const [name, setName] = useState('');
  const [importance, setImportance] = useState<number>(TASK_PRIORITY_OPTIONS[0].value);
  const [schedule, setSchedule] = useState<Schedule>(initialDate ? 'custom' : defaultSchedule);
  const [customSchedule, setCustomSchedule] = useState(() => customDateTime(initialDate));
  const [customScheduleOpen, setCustomScheduleOpen] = useState(false);
  const [reminderMinutesBefore, setReminderMinutesBefore] = useState<number | null>(null);
  const [customScheduleDraft, setCustomScheduleDraft] = useState(() => dateFromScheduleValue(null));
  const [calendarId, setCalendarId] = useState(initialCalendarId ?? '');
  const nameInputRef = useRef<TextInput>(null);
  const previousSchedule = useRef<Exclude<Schedule, 'custom'>>(defaultSchedule);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return undefined;
    const focusTimer = setTimeout(() => nameInputRef.current?.focus(), 220);
    return () => clearTimeout(focusTimer);
  }, [visible]);

  function reset() {
    setName('');
    setImportance(TASK_PRIORITY_OPTIONS[0].value);
    setSchedule(initialDate ? 'custom' : defaultSchedule);
    setCustomSchedule(customDateTime(initialDate));
    setCustomScheduleOpen(false);
    setCalendarId(initialCalendarId ?? '');
    setReminderMinutesBefore(null);
    setError(null);
  }

  function close() {
    reset();
    onClose();
  }

  function chooseSchedule(choice: Schedule) {
    if (choice === 'custom') {
      if (schedule !== 'custom') previousSchedule.current = schedule;
      setCustomScheduleDraft(dateFromScheduleValue(customSchedule));
      setSchedule('custom');
      setCustomScheduleOpen(true);
      return;
    }
    setSchedule(choice);
    if (choice === 'none') setReminderMinutesBefore(null);
  }

  function cancelCustomSchedule() {
    setCustomScheduleOpen(false);
    if (!customSchedule) setSchedule(previousSchedule.current);
  }

  function saveCustomSchedule() {
    setCustomSchedule(localDateTime(customScheduleDraft));
    setSchedule('custom');
    setCustomScheduleOpen(false);
  }

  async function submit() {
    if (!name.trim()) {
      setError('Give the task a name.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const task = await api.tasks.create({
        name: name.trim(),
        description: '',
        scheduledPerformDateTime: schedule === 'none'
          ? null
          : schedule === 'custom' ? customSchedule : scheduledDate(schedule),
        tag: '',
        importance,
        reminderMinutesBefore,
        ...((calendarId || initialCalendarId) ? { calendarId: calendarId || initialCalendarId } : {}),
      });
      await onCreated(task);
      close();
    } catch (cause) {
      setError(reportError('Could not create task', cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalSheet
      visible={visible}
      onClose={close}
      title="New task"
      footer={<AppButton label="Add task" icon="add" loading={saving} onPress={() => void submit()} />}>
      <AppInput ref={nameInputRef} label="What needs doing?" value={name} onChangeText={setName} error={error ?? undefined} />
      <CalendarDestinationField calendars={calendarOptions} value={calendarId} onChange={setCalendarId} />
      <AppText variant="label">When</AppText>
      <ChoiceChips value={schedule} onChange={chooseSchedule} options={[
        { value: 'none', label: 'No date' },
        { value: 'today', label: 'Today' },
        { value: 'tomorrow', label: 'Tomorrow' },
        { value: 'custom', label: 'Custom' },
      ]} />
      {schedule === 'custom' && customSchedule && (
        <AppText variant="caption" color="muted">
          {`Set for ${new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(customSchedule))}`}
        </AppText>
      )}
      <AppText variant="label">Priority</AppText>
      <ChoiceChips value={importance} onChange={setImportance} options={[...TASK_PRIORITY_OPTIONS]} fillSelected />
      {schedule !== 'none' && (
        <TaskReminderField
          value={reminderMinutesBefore}
          scheduledDateTime={schedule === 'custom' ? customSchedule : scheduledDate(schedule)}
          onChange={setReminderMinutesBefore}
        />
      )}
      <AppPopup
        visible={customScheduleOpen}
        title="Custom schedule"
        showIcon={false}
        onClose={cancelCustomSchedule}
        dismissOnBackdrop={false}
        scrollContent
        footer={(
          <View style={styles.popupActions}>
            <AppButton style={styles.popupAction} variant="secondary" label="Cancel" onPress={cancelCustomSchedule} />
            <AppButton style={styles.popupAction} label="Done" onPress={saveCustomSchedule} />
          </View>
        )}>
        <TaskDateTimePicker key={`${customScheduleOpen}-${customSchedule}`} value={customScheduleDraft} onChange={setCustomScheduleDraft} />
      </AppPopup>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  popupActions: { flexDirection: 'row', gap: 10 },
  popupAction: { flex: 1 },
});
