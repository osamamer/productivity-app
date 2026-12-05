/** The day is done when it has tasks and every one is completed; an empty day is not a finished one. */
export function allDayTasksComplete(tasks: ReadonlyArray<{ completed: boolean }>): boolean {
  return tasks.length > 0 && tasks.every(task => task.completed);
}
