import { useCallback, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppPopup } from '@/components/ui/AppPopup';
import { hasRecurringTask, planBulkTaskDeletion, type RecurringDeleteScope } from '@/lib/bulkTaskDeletion';
import { useAppPopup } from '@/providers/PopupProvider';
import { api } from '@/services/api';
import type { Task } from '@/types/models';

const SCOPE_MESSAGES: Record<RecurringDeleteScope, string> = {
  occurrence: 'Recurring tasks will be removed from the selected dates only. Their series stay.',
  future: 'Later occurrences of the selected recurring tasks will be removed. The selected ones stay.',
  series: 'Every occurrence of the selected recurring tasks, past and future, will be removed.',
};

/**
 * Deletes a multi-selection, asking first which occurrences to remove when it holds a recurring task.
 * `onDeleting` runs once the user has confirmed, before any request.
 * Resolves to whether anything was deleted; `refreshNeeded` is true when occurrences that were not
 * selected went too, so the caller should reload rather than just drop the selected rows.
 */
export function useBulkTaskDeletion() {
  const { confirm } = useAppPopup();
  const [choiceOpen, setChoiceOpen] = useState(false);
  const choiceRef = useRef<((scope: RecurringDeleteScope | null) => void) | null>(null);

  const chooseScope = useCallback(() => new Promise<RecurringDeleteScope | null>(resolve => {
    choiceRef.current = resolve;
    setChoiceOpen(true);
  }), []);

  const finishChoice = useCallback((scope: RecurringDeleteScope | null) => {
    setChoiceOpen(false);
    choiceRef.current?.(scope);
    choiceRef.current = null;
  }, []);

  const deleteTasks = useCallback(async (tasks: Task[], onDeleting?: () => void): Promise<{ deleted: boolean; refreshNeeded: boolean }> => {
    const none = { deleted: false, refreshNeeded: false };
    if (!tasks.length) return none;
    const scope = hasRecurringTask(tasks) ? await chooseScope() : 'occurrence';
    if (!scope) return none;
    const count = tasks.length === 1 ? '1 task' : `${tasks.length} tasks`;
    const message = hasRecurringTask(tasks)
      ? `${count} selected. ${SCOPE_MESSAGES[scope]}`
      : `${count} will be deleted.`;
    const title = tasks.length === 1 ? 'Delete selected task?' : 'Delete selected tasks?';
    if (!await confirm(title, message, 'Delete')) return none;
    onDeleting?.();

    await Promise.all(planBulkTaskDeletion(tasks, scope).map(({ kind, taskId }) => {
      if (kind === 'occurrence') return api.tasks.removeOccurrence(taskId);
      if (kind === 'future') return api.tasks.removeFutureOccurrences(taskId);
      return api.tasks.remove(taskId);
    }));
    return { deleted: true, refreshNeeded: scope !== 'occurrence' && hasRecurringTask(tasks) };
  }, [chooseScope, confirm]);

  const popup = (
    <AppPopup
      visible={choiceOpen}
      showIcon={false}
      title="Delete recurring tasks?"
      message="The selection includes recurring tasks. Choose which of their occurrences to remove."
      onClose={() => finishChoice(null)}
      dismissOnBackdrop={false}
      footer={(
        <View style={styles.choices}>
          <AppButton style={styles.choice} label="Selected occurrences" variant="secondary"
            onPress={() => finishChoice('occurrence')} />
          <AppButton style={styles.choice} label="Future occurrences" variant="secondary"
            onPress={() => finishChoice('future')} />
          <AppButton style={styles.choice} label="All occurrences" variant="danger"
            onPress={() => finishChoice('series')} />
          <AppButton style={styles.choice} label="Cancel" variant="secondary"
            onPress={() => finishChoice(null)} />
        </View>
      )} />
  );

  return { deleteTasks, popup };
}

const styles = StyleSheet.create({
  choices: { gap: 10 },
  choice: { width: '100%' },
});
