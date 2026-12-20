import { describe, expect, it } from 'vitest';
import { finishesWithin } from './startupWait';

describe('waiting for the identity server at startup', () => {
    it('gives up on a request that hangs', async () => {
        expect(await finishesWithin(new Promise(() => {}), 5)).toBe(false);
    });

    it('waits for one that answers, and passes its failure on', async () => {
        expect(await finishesWithin(Promise.resolve(), 1_000)).toBe(true);
        await expect(finishesWithin(Promise.reject(new Error('down')), 1_000)).rejects.toThrow('down');
    });
});
