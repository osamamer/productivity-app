/** Where the Tasks page was left, so coming back to it carries on from there. */
export type TaskPagePlace = {
    taskId: string | null;
    scrollTop: number;
    /** How far the highlighted task's box was scrolled, for the task it names. */
    panelScrollTop?: number;
    panelTaskId?: string | null;
    /** How far that task's subtasks were scrolled, for the task it names. */
    subtasksScrollTop?: number;
    subtasksTaskId?: string;
    /** How many upcoming and leftover tasks "show more" had brought up. */
    upcomingLimit?: number;
    leftoverLimit?: number;
};

const KEY = 'claritard:task-page-place';
const START: TaskPagePlace = { taskId: null, scrollTop: 0 };

export function readTaskPagePlace(): TaskPagePlace {
    try {
        const stored = JSON.parse(window.sessionStorage.getItem(KEY) ?? 'null') as Partial<TaskPagePlace> | null;
        return { ...START, ...stored };
    } catch (error) {
        console.warn('Unable to read where the Tasks page was left.', error);
        return START;
    }
}

export function saveTaskPagePlace(changes: Partial<TaskPagePlace>): void {
    try {
        window.sessionStorage.setItem(KEY, JSON.stringify({ ...readTaskPagePlace(), ...changes }));
    } catch (error) {
        console.warn('Unable to remember where the Tasks page was left.', error);
    }
}
