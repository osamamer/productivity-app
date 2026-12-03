type CompletableTask = { taskId: string; completed: boolean };

type PendingCompletion = {
  completed: boolean;
  /** The latest list load already started when the save finished; that load may still carry the old state. */
  savedDuringLoad: number | null;
};

/**
 * Completion changes the server may not have answered with yet. Lists loaded meanwhile are corrected with them,
 * so a refresh that overlaps a tap never flips the task back.
 */
export class PendingCompletions {
  private readonly pending = new Map<string, PendingCompletion>();

  start(taskId: string, completed: boolean): void {
    this.pending.set(taskId, { completed, savedDuringLoad: null });
  }

  saved(taskId: string, latestLoad: number): void {
    const change = this.pending.get(taskId);
    if (change) change.savedDuringLoad = latestLoad;
  }

  discard(taskId: string): void {
    this.pending.delete(taskId);
  }

  clear(): void {
    this.pending.clear();
  }

  /** Applies the changes to the result of load number `load`, forgetting those it already includes. */
  applyTo<T extends CompletableTask>(tasks: T[], load: number): T[] {
    this.pending.forEach((change, taskId) => {
      if (change.savedDuringLoad !== null && load > change.savedDuringLoad) this.pending.delete(taskId);
    });
    return tasks.map(task => {
      const change = this.pending.get(task.taskId);
      return change && change.completed !== task.completed ? { ...task, completed: change.completed } : task;
    });
  }
}
