const KEY = 'claritard:home-attention-hidden';

type Stored = { date: string; ids: string[] };

function read(): Stored | null {
    try {
        const stored = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as Stored | null;
        return stored && typeof stored.date === 'string' && Array.isArray(stored.ids) ? stored : null;
    } catch {
        return null;
    }
}

/** The Home attention items hidden on `date`, on this device. Another day starts with none hidden. */
export function hiddenAttention(date: string): string[] {
    const stored = read();
    return stored?.date === date ? stored.ids : [];
}

/** Hides an item for the rest of `date`; returns everything hidden that day. */
export function hideAttention(date: string, id: string): string[] {
    const ids = [...hiddenAttention(date).filter(hidden => hidden !== id), id];
    try {
        window.localStorage.setItem(KEY, JSON.stringify({ date, ids }));
    } catch (error) {
        // Still hidden for this visit; it may come back after a reload.
        console.error('Could not remember a hidden Home suggestion:', error);
    }
    return ids;
}
