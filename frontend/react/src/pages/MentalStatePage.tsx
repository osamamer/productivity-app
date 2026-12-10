import { CompactPopover } from '../components/CompactPopover';
import { useEffect, useRef, useState } from 'react';
import {
    Alert, Box, Button, CircularProgress,
    DialogActions, DialogContent, DialogContentText, DialogTitle,
    Stack, Typography,
} from '@mui/material';
import { PageWrapper } from '../components/PageWrapper';
import { MentalStateCard } from '../components/mental-state/MentalStateCard';
import { MentalStateHistory } from '../components/mental-state/MentalStateHistory';
import { BackToMentalButton } from '../components/BackToMentalButton';
import { mentalStateService } from '../services/api/mentalStateService';
import { sideNavSnapshotCache } from '../services/cache/sideNavSnapshotCache';
import { MentalStateCheckIn } from '../types/MentalState';
import { useAppRefresh } from '../hooks/useAppRefresh';
import { keepUnchanged } from '../services/utils/keepUnchanged';
import { isCurrentMentalState } from '../../../shared/mentalStateWindow.ts';

function isCurrentCheckIn(checkIn: MentalStateCheckIn | null, now: number): boolean {
    return isCurrentMentalState(checkIn?.recordedAt, now);
}

export function MentalStatePage() {
    const [history, setHistory] = useState<MentalStateCheckIn[]>(() => mentalStateService.getCachedHistory(40) ?? []);
    const [selected, setSelected] = useState<MentalStateCheckIn | null>(null);
    const [loading, setLoading] = useState(() => mentalStateService.getCachedHistory(40) === undefined);
    const [error, setError] = useState<string | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<MentalStateCheckIn | null>(null);
    const [deleteAnchorPosition, setDeleteAnchorPosition] = useState<{ top: number; left: number } | null>(null);
    const [deleting, setDeleting] = useState(false);
    const [now, setNow] = useState(() => Date.now());
    const historyMutationVersion = useRef(0);

    useEffect(() => {
        const interval = window.setInterval(() => setNow(Date.now()), 60_000);
        return () => window.clearInterval(interval);
    }, []);

    useEffect(() => {
        let cancelled = false;
        const loadVersion = historyMutationVersion.current;
        mentalStateService.getHistory(40)
            .then(checkIns => {
                if (cancelled || historyMutationVersion.current !== loadVersion) return;
                setHistory(checkIns);
                setSelected(null);
            })
            .catch(requestError => {
                console.error('Failed to load mental state history:', requestError);
                if (!cancelled) setError('Could not load your previous mental state check-ins.');
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => { cancelled = true; };
    }, []);

    useAppRefresh(() => {
        const loadVersion = historyMutationVersion.current;
        mentalStateService.getHistory(40, true)
            .then(checkIns => {
                if (historyMutationVersion.current !== loadVersion) return;
                setHistory(current => keepUnchanged(current, checkIns));
            })
            .catch(requestError => console.error('Failed to refresh mental state history:', requestError));
    });

    const handleSaved = (checkIn: MentalStateCheckIn) => {
        historyMutationVersion.current += 1;
        setHistory(current => [checkIn, ...current]);
        // The clock below ticks once a minute; the new check-in is later than its last tick.
        setNow(Date.now());
        setSelected(null);
        setError(null);
        sideNavSnapshotCache.updateMentalState(checkIn.state);
    };

    async function handleDelete() {
        if (!deleteTarget || deleting) return;

        const target = deleteTarget;
        setDeleting(true);
        setError(null);
        try {
            await mentalStateService.deleteCheckIn(target.id);
            historyMutationVersion.current += 1;
            const remaining = history.filter(checkIn => checkIn.id !== target.id);
            setHistory(remaining);
            setSelected(current => current?.id === target.id ? null : current);
            if (history[0]?.id === target.id) {
                const next = remaining[0];
                sideNavSnapshotCache.updateMentalState(
                    next && isCurrentCheckIn(next, Date.now())
                        ? next.state
                        : null,
                );
            }
            setDeleteTarget(null);
        } catch (requestError) {
            console.error('Failed to delete mental state check-in:', requestError);
            setError('Could not delete this check-in. Please try again.');
        } finally {
            setDeleting(false);
        }
    }

    const latestCheckIn = history[0] ?? null;
    const currentCheckIn = isCurrentCheckIn(latestCheckIn, now) ? latestCheckIn : null;
    const displayedCheckIn = selected ?? currentCheckIn;
    const displayedIsMostRecent = displayedCheckIn !== null && displayedCheckIn.id === latestCheckIn?.id;

    return (
        <PageWrapper>
            <Box sx={{ width: '100%', maxWidth: 1040, mx: 'auto', pb: 3, textAlign: 'left', display: 'flex', flexDirection: 'column' }}>
                <BackToMentalButton />
                <Box sx={{ width: '100%' }}>
                    <Box sx={{ mb: 2 }}>
                        <Typography variant="h4" fontWeight={750} sx={{ letterSpacing: '-0.02em' }}>Mental state</Typography>
                        <Typography color="text.secondary" sx={{ mt: 0.5 }}>
                            A quick check-in for the state you are in right now.
                        </Typography>
                    </Box>

                    {error && <Alert severity="warning" sx={{ mb: 2 }}>{error}</Alert>}

                    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1fr) 250px' }, gap: 2, alignItems: 'start' }}>
                        <Stack spacing={2}>
                            <MentalStateCard
                                loading={loading}
                                checkIn={displayedCheckIn}
                                isCurrent={displayedCheckIn !== null && displayedCheckIn.id === currentCheckIn?.id}
                                isMostRecent={displayedIsMostRecent}
                                onSaved={handleSaved}
                                onGoToMostRecent={() => {
                                    if (latestCheckIn) setSelected(latestCheckIn);
                                }}
                            />
                        </Stack>
                        <MentalStateHistory
                            checkIns={history}
                            selectedId={selected?.id ?? currentCheckIn?.id ?? null}
                            onSelect={setSelected}
                            onDelete={(checkIn, anchorPosition) => {
                                setDeleteTarget(checkIn);
                                setDeleteAnchorPosition(anchorPosition);
                            }}
                        />
                    </Box>
                </Box>
            </Box>
            <CompactPopover
                open={deleteTarget !== null}
                onClose={() => { if (!deleting) setDeleteTarget(null); }}
                anchorPosition={deleteAnchorPosition ?? undefined}
                maxWidth="xs"
                compactConfirmation
            >
                <DialogTitle>Delete this check-in?</DialogTitle>
                <DialogContent>
                    <DialogContentText>
                        This will permanently remove this mental-state check-in. This cannot be undone.
                    </DialogContentText>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setDeleteTarget(null)} disabled={deleting}>Cancel</Button>
                    <Button color="error" onClick={() => { void handleDelete(); }} disabled={deleting}>
                        {deleting ? <CircularProgress size={18} color="inherit" /> : 'Delete'}
                    </Button>
                </DialogActions>
            </CompactPopover>
        </PageWrapper>
    );
}

export default MentalStatePage;
