import type { AlarmSetting } from '../../services/api/alarms';

/** The server takes 1 to 240 minutes. */
export function isValidAlarmSetting({ escalateAfterMinutes: minutes }: AlarmSetting): boolean {
    return minutes === null || (minutes >= 1 && minutes <= 240);
}
