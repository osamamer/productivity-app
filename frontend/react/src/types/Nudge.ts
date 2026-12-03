export type NudgeKind = 'FOR_ME' | 'DRIFT' | 'PATH' | 'POSTPONED';

export interface NudgePreference {
    enabled: boolean;
    dailyLimit: number;
    forMe: boolean;
    drift: boolean;
    path: boolean;
    postponed: boolean;
}

export interface Nudge {
    date: string;
    kind: NudgeKind;
    // The task it is about, or the path.
    subject: string;
    response: string | null;
    createdAt: string;
}

export interface PostponedTask {
    taskId: string;
    name: string;
    times: number;
}

export interface NudgeState {
    date: string;
    preference: NudgePreference;
    // Null until the morning question is answered; `taskId` is null for "nothing today".
    morning: { taskId: string | null } | null;
    // The last two weeks, oldest first.
    recent: Nudge[];
    postponedTasks: PostponedTask[];
}
