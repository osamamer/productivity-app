/**
 * Saves that can take a while (repeating events and tasks) run here after their dialog has
 * closed. `BackgroundWorkSnackbar` shows a small loading message while any run, and the error
 * if one fails, since its dialog is no longer there to show it.
 */
export type BackgroundWorkState =
    | { status: 'idle' }
    | { status: 'running'; id: number; label: string }
    | { status: 'failed'; id: number; message: string };

// Quick saves finish before the message would show, so it never flashes.
export const BACKGROUND_WORK_SHOW_DELAY_MS = 300;

let state: BackgroundWorkState = { status: 'idle' };
let nextId = 1;
const running = new Map<number, string>();
const listeners = new Set<() => void>();

function set(next: BackgroundWorkState) {
    state = next;
    listeners.forEach(listener => listener());
}

function showLatestRunning() {
    const entries = [...running.entries()];
    if (entries.length === 0) {
        if (state.status === 'running') set({ status: 'idle' });
        return;
    }
    const [id, label] = entries[entries.length - 1];
    set({ status: 'running', id, label });
}

function errorMessage(error: unknown): string | null {
    if (error && typeof error === 'object') {
        const response = (error as { response?: { data?: { message?: unknown } } }).response;
        if (typeof response?.data?.message === 'string') return response.data.message;
    }
    return error instanceof Error && error.message ? error.message : null;
}

export const backgroundWork = {
    get: (): BackgroundWorkState => state,
    subscribe(listener: () => void): () => void {
        listeners.add(listener);
        return () => listeners.delete(listener);
    },
    /**
     * Runs `work` without waiting for it. `label` is the loading text ("Saving “Gym”…"),
     * `failure` the start of the error ("Couldn't save “Gym”").
     */
    run(label: string, failure: string, work: () => Promise<unknown>): void {
        const id = nextId++;
        const reveal = setTimeout(() => {
            running.set(id, label);
            showLatestRunning();
        }, BACKGROUND_WORK_SHOW_DELAY_MS);
        void work().then(
            () => {
                clearTimeout(reveal);
                running.delete(id);
                showLatestRunning();
            },
            error => {
                clearTimeout(reveal);
                running.delete(id);
                console.error(`${failure}:`, error);
                const detail = errorMessage(error);
                set({ status: 'failed', id, message: detail ? `${failure}: ${detail}` : `${failure}.` });
            },
        );
    },
    dismiss(id: number) {
        if (state.status !== 'idle' && state.id === id) set({ status: 'idle' });
    },
};
