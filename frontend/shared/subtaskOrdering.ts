/**
 * How a task's subtasks are ordered, shared by web and mobile. It mirrors the backend query
 * (display order, then creation time, then id) so a list built on the client never reshuffles
 * when the server's copy arrives.
 */
export type OrderedSubtask = {
    taskId: string;
    displayOrder: number;
    creationDateTime: string;
};

export function compareSubtasks(first: OrderedSubtask, second: OrderedSubtask): number {
    if (first.displayOrder !== second.displayOrder) return first.displayOrder - second.displayOrder;
    const firstCreated = Date.parse(first.creationDateTime);
    const secondCreated = Date.parse(second.creationDateTime);
    if (Number.isFinite(firstCreated) && Number.isFinite(secondCreated) && firstCreated !== secondCreated) {
        return firstCreated - secondCreated;
    }
    if (first.taskId === second.taskId) return 0;
    return first.taskId < second.taskId ? -1 : 1;
}

export function sortSubtasks<T extends OrderedSubtask>(items: T[]): T[] {
    return [...items].sort(compareSubtasks);
}

/** The display order the backend gives a subtask created now: one past the last, or 0 when first. */
export function nextSubtaskDisplayOrder(items: OrderedSubtask[]): number {
    return items.length === 0 ? 0 : Math.max(...items.map(item => item.displayOrder)) + 1;
}
