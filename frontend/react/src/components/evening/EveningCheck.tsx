import { useEffect } from 'react';
import { DialogContent, DialogTitle } from '@mui/material';
import { useEvening } from '../../hooks/useEvening';
import { eveningStore } from '../../services/cache/eveningStore';
import { CompactPopover } from '../CompactPopover';
import { EveningCheckForm } from './EveningCheckForm';
import { useAutoOut } from './useAutoOut';

const ASKED_KEY = 'claritard:evening-asked';

/**
 * The day-end question, from anywhere in the app. It opens by itself once, in the half hour before
 * the evening, and never over a running focus session; Home offers it again after that.
 */
export function EveningCheck({ focusRunning }: { focusRunning: boolean }) {
    const { date, phase, evening, preference, checkOpen } = useEvening();
    const answered = Boolean(evening?.answer);
    const checkingCalendar = useAutoOut({ date, preference, answered });
    const ask = phase === 'check' && !answered && !focusRunning && !checkingCalendar;

    useEffect(() => {
        if (!ask || window.localStorage.getItem(ASKED_KEY) === date) return;
        window.localStorage.setItem(ASKED_KEY, date);
        eveningStore.setCheckOpen(true);
    }, [ask, date]);

    const close = () => eveningStore.setCheckOpen(false);
    return (
        <CompactPopover open={checkOpen} onClose={close} fullWidth maxWidth="xs">
            <DialogTitle>How was today?</DialogTitle>
            <DialogContent dividers>
                {checkOpen && <EveningCheckForm date={date} evening={evening} onDone={close} />}
            </DialogContent>
        </CompactPopover>
    );
}
