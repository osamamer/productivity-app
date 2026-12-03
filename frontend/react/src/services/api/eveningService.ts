import { apiFetch } from '../utils/apiFetch';
import { getAuthHeaders } from '../utils/authHeaders';
import { EveningEntry, EveningPreference, EveningState } from '../../types/Evening';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8080';
const EVENINGS_URL = `${API_BASE_URL}/api/v1/evenings`;

async function readJson<T>(response: Response, failure: string): Promise<T> {
    if (!response.ok) throw new Error(failure);
    return response.json() as Promise<T>;
}

async function put<T>(path: string, body: unknown, failure: string): Promise<T> {
    return readJson(await apiFetch(`${EVENINGS_URL}/${path}`, {
        method: 'PUT',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    }), failure);
}

export const eveningService = {
    async get(date: string): Promise<EveningState> {
        return readJson(await apiFetch(`${EVENINGS_URL}/${date}`, { headers: getAuthHeaders() }), 'Could not load your evening.');
    },

    save(date: string, entry: EveningEntry): Promise<EveningState> {
        return put(date, entry, 'Could not save your evening.');
    },

    savePreference(preference: EveningPreference): Promise<EveningPreference> {
        return put('preference', preference, 'Could not save your evening settings.');
    },
};
