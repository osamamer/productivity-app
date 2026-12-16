import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Task, TaskGroup } from '@/types/models';

/** The last task workspace seen on this device, so Home and Tasks open with it while the server answers. */
export interface TaskWorkspaceSnapshot {
  tasks: Task[];
  groups: TaskGroup[];
}

const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function storageKey(userId: string): string {
  return `solife.${userId}.task-workspace`;
}

export async function readTaskWorkspaceSnapshot(userId: string): Promise<TaskWorkspaceSnapshot | null> {
  try {
    const stored = await AsyncStorage.getItem(storageKey(userId));
    if (!stored) return null;
    const parsed = JSON.parse(stored) as Partial<TaskWorkspaceSnapshot> & { savedAt?: number };
    if (!Array.isArray(parsed.tasks) || !Array.isArray(parsed.groups)) return null;
    if (typeof parsed.savedAt !== 'number' || Date.now() - parsed.savedAt > MAX_AGE_MS) return null;
    return { tasks: parsed.tasks, groups: parsed.groups };
  } catch (cause) {
    console.warn('Could not read the task workspace kept on the device:', cause);
    return null;
  }
}

export function writeTaskWorkspaceSnapshot(userId: string, snapshot: TaskWorkspaceSnapshot): void {
  void AsyncStorage.setItem(storageKey(userId), JSON.stringify({ ...snapshot, savedAt: Date.now() }))
    .catch(cause => console.warn('Could not keep the task workspace on the device:', cause));
}

export function removeTaskWorkspaceSnapshot(userId: string): void {
  void AsyncStorage.removeItem(storageKey(userId))
    .catch(cause => console.warn('Could not remove the task workspace kept on the device:', cause));
}
