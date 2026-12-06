export type NotificationType =
    | 'CALENDAR_EVENT'
    | 'TASK_REMINDER'
    | 'MENTAL_STATE_CHECKUP'
    | 'EVENING_CHECK'
    | 'EVENING_LANDING'
    | 'POMODORO_FOCUS_ENDED'
    | 'POMODORO_BREAK_ENDED'
    | 'POMODORO_COMPLETED'
    | 'MEDITATION_COMPLETED';

export type ApplicationNotification = {
    notificationId: string;
    type: NotificationType;
    title: string;
    body: string | null;
    targetUrl: string | null;
    scheduledAt: string;
    eventStart: string | null;
    allDay: boolean | null;
    taskId: string | null;
    // Null for event and task reminders, which stay until dismissed.
    expiresAt?: string | null;
};
