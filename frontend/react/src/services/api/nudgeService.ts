import { apiFetch } from '../utils/apiFetch';
import { getAuthHeaders } from '../utils/authHeaders';
import { NudgeKind, NudgePreference, NudgeState } from '../../types/Nudge';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8080';
const NUDGES_URL = `${API_BASE_URL}/api/v1/nudges`;

async function request<T>(path: string, failure: string, method = 'GET', body?: unknown): Promise<T> {
    const response = await apiFetch(`${NUDGES_URL}/${path}`, {
        method,
        headers: { ...getAuthHeaders(), ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) throw new Error(failure);
    return response.json() as Promise<T>;
}

export const nudgeService = {
    get: (date: string) => request<NudgeState>(date, 'Could not load nudges.'),

    savePreference: (preference: NudgePreference) => (
        request<NudgePreference>('preference', 'Could not save nudge settings.', 'PUT', preference)
    ),

    saveMorning: (date: string, taskId: string | null) => (
        request<NudgeState>(`${date}/morning`, 'Could not save your pick.', 'PUT', { taskId })
    ),

    /** Asks to show a nudge; show it only if the answer contains it. */
    show: (date: string, kind: NudgeKind, subject: string) => (
        request<NudgeState>(date, 'Could not record a nudge.', 'POST', { kind, subject })
    ),

    answer: (date: string, kind: NudgeKind, response: string) => (
        request<NudgeState>(`${date}/${kind}/response`, 'Could not save your answer.', 'PUT', { response })
    ),
};
