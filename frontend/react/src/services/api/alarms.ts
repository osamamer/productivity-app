import { apiFetch } from '../utils/apiFetch';
import { getAuthHeaders } from '../utils/authHeaders';

export interface RingOptions {
    sound: 'CHIME' | 'BEACON' | 'PULSE' | 'DAWN';
    volume: number;
    riseSeconds: number;
    vibrate: boolean;
    snoozeMinutes: number;
    maxSnoozes: number;
    challenge: 'NONE' | 'PHRASE';
}

export interface AlarmPreferences {
    defaults: RingOptions;
    escalateAfterMinutes: number;
    wakeEnabled: boolean;
    wakeTime: string;
    wakeDays: string[];
    wakeOptions: RingOptions | null;
    bedtimeOptions: RingOptions | null;
    bedtimeEnabled: boolean;
    bedtimeDays: string[];
    timeZone: string;
}

export interface AlarmSetting {
    kind: 'NOTIFICATION' | 'ALARM';
    escalateAfterMinutes: number | null;
    options: RingOptions | null;
}

export interface Alarm {
    key: string;
    title: string;
    body: string;
    at: string;
    options: RingOptions;
}

export async function alarms<T>(path: string, body?: unknown, method = body ? 'PUT' : 'GET'): Promise<T> {
    const response = await apiFetch(`${import.meta.env.VITE_API_URL || 'http://localhost:8080'}/api/v1/alarms/${path}`, {
        method, headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error('Could not update alarms. Check your connection and try again.');
    if (method !== 'GET') window.dispatchEvent(new Event('alarms-changed'));
    return response.status === 204 ? undefined : response.json();
}
