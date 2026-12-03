import { useCallback, useState } from 'react';

/** Runs one of a card's choices, keeping its buttons off meanwhile and saying when it failed. */
export function useNudgeAction() {
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    const run = useCallback(async (work: () => Promise<unknown>) => {
        setBusy(true);
        setFailed(false);
        try {
            await work();
        } catch (error) {
            console.error('Could not finish the nudge:', error);
            setFailed(true);
        } finally {
            setBusy(false);
        }
    }, []);
    return { busy, failed, run };
}
