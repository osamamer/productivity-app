import { useCallback } from 'react';
import {
    createPomodoroFormDefaults,
    getPomodoroConfig,
    NORMAL_POMODORO_CONFIG,
    readPomodoroFormPreferences,
} from '../services/api/pomodoroConfigService';
import { taskService } from '../services/api/taskService';
import { primePomodoroTransitionSound } from '../services/pomodoroTransitionSound';
import { usePomodoroActions } from './usePomodoro';

/**
 * Starts a focus session (a Pomodoro) on a task with the durations the user last used, the same
 * as the Start button on a task row. Rejects when focus is already running on another task.
 */
export function useStartFocus() {
    const { canStartPomodoroForTask, refreshActivePomodoro } = usePomodoroActions();
    return useCallback(async (taskId: string) => {
        if (!canStartPomodoroForTask(taskId)) throw new Error('Focus is already running on another task');
        const config = await getPomodoroConfig().catch(() => NORMAL_POMODORO_CONFIG);
        const form = readPomodoroFormPreferences() ?? createPomodoroFormDefaults(config);
        primePomodoroTransitionSound();
        await taskService.startPomodoro(
            taskId, form.focusDuration, form.shortBreakDuration, form.longBreakDuration,
            form.numFocuses, form.longBreakCooldown, config.secondsMode,
        );
        await refreshActivePomodoro(true);
    }, [canStartPomodoroForTask, refreshActivePomodoro]);
}
