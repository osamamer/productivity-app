import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BACKGROUND_WORK_SHOW_DELAY_MS, backgroundWork } from './backgroundWork';

describe('background work after a dialog closes', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => {
        const state = backgroundWork.get();
        if (state.status !== 'idle') backgroundWork.dismiss(state.id);
        vi.useRealTimers();
    });

    it('never shows a message for a save that finishes quickly', async () => {
        backgroundWork.run('Saving…', "Couldn't save", () => Promise.resolve());
        await vi.advanceTimersByTimeAsync(BACKGROUND_WORK_SHOW_DELAY_MS * 2);
        expect(backgroundWork.get().status).toBe('idle');
    });

    it('shows the loading text while a slow save runs, then clears it', async () => {
        let finish!: () => void;
        backgroundWork.run('Saving “Gym”…', "Couldn't save “Gym”", () => new Promise<void>(resolve => { finish = resolve; }));
        await vi.advanceTimersByTimeAsync(BACKGROUND_WORK_SHOW_DELAY_MS);
        expect(backgroundWork.get()).toMatchObject({ status: 'running', label: 'Saving “Gym”…' });
        finish();
        await vi.advanceTimersByTimeAsync(0);
        expect(backgroundWork.get().status).toBe('idle');
    });

    it('reports a failure with the server message, since the dialog is gone', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        backgroundWork.run('Saving…', "Couldn't save “Gym”", () => Promise.reject(new Error('Network down')));
        await vi.advanceTimersByTimeAsync(0);
        expect(backgroundWork.get()).toMatchObject({ status: 'failed', message: "Couldn't save “Gym”: Network down" });
    });
});
