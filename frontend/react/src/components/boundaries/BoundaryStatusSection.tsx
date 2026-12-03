import { useEffect, useMemo, useState } from 'react';
import { Box, LinearProgress, Paper, Typography } from '@mui/material';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import InsightsRoundedIcon from '@mui/icons-material/InsightsRounded';
import type { TimeoutState } from '../../services/desktop';
import { BOUNDARY_ICON_SIZE, BoundaryIcon } from './BoundaryIcon';
import { BoundarySectionHeader } from './BoundarySection';
import { sectionPaperSx } from './boundaryStyles';
import { boundaryStatusRows, type BoundaryStatusRow } from './boundaryStatus';
import { formatDuration } from './boundaryText';

const TICK_MS = 1000;
// The side navigation takes a varying share of the window, so columns depend on the list's own width.
const WIDE = '@container (min-width: 760px)';
// Rows share the list's columns (subgrid), so each column lines up whatever its text says.
const STATUS_COLUMNS = 'minmax(0, 1.3fr) minmax(0, 1.3fr) minmax(180px, 1fr) minmax(80px, max-content) 20px';
const ICON_GAP = 12;
// Narrow rows stack under the name instead of under the icon.
const cellSx = { minWidth: 0, pl: `${BOUNDARY_ICON_SIZE + ICON_GAP}px`, [WIDE]: { pl: 0 } } as const;

/** Where every limited app and site stands today: time left, the running session, opens. A row opens its settings. */
export function BoundaryStatusSection({ state, onOpen }: { state: TimeoutState; onOpen: (key: string) => void }) {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const interval = window.setInterval(() => setNow(Date.now()), TICK_MS);
        return () => window.clearInterval(interval);
    }, []);
    const rows = useMemo(() => boundaryStatusRows(state, now), [state, now]);
    if (!rows.length) return null;

    return (
        <Paper elevation={0} sx={sectionPaperSx}>
            <BoundarySectionHeader
                Icon={InsightsRoundedIcon}
                title="Today"
                description="Time left today, the session running now and how many sessions started, for every app and site with a limit."
            />
            <Box sx={{ containerType: 'inline-size' }}>
                <Box
                    component="ul"
                    aria-label="Boundary status"
                    sx={{
                        listStyle: 'none',
                        m: 0,
                        p: 0,
                        border: 1,
                        borderColor: 'divider',
                        borderRadius: 2,
                        display: 'grid',
                        gridTemplateColumns: 'minmax(0, 1fr)',
                        // Raleway's default figures vary in height and width.
                        fontVariantNumeric: 'lining-nums tabular-nums',
                        [WIDE]: { gridTemplateColumns: STATUS_COLUMNS, columnGap: 4 },
                    }}
                >
                    {rows.map(row => <StatusRow key={row.key} row={row} onOpen={() => onOpen(row.key)} />)}
                </Box>
            </Box>
        </Paper>
    );
}

function StatusRow({ row, onOpen }: { row: BoundaryStatusRow; onOpen: () => void }) {
    return (
        <Box
            component="li"
            role="button"
            tabIndex={0}
            aria-label={`${row.name}: open its settings`}
            onClick={onOpen}
            onKeyDown={event => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                onOpen();
            }}
            sx={{
                cursor: 'pointer',
                transition: 'background-color 120ms',
                '&:hover': { bgcolor: 'action.hover' },
                '&:focus-visible': { outline: 2, outlineColor: 'primary.main', outlineOffset: -2 },
                display: 'grid',
                gridColumn: '1 / -1',
                gridTemplateColumns: 'subgrid',
                alignItems: 'center',
                rowGap: 0.75,
                px: 2,
                py: 1.5,
                '& + &': { borderTop: 1, borderColor: 'divider' },
                [WIDE]: { minHeight: 64 },
            }}
        >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: `${ICON_GAP}px`, minWidth: 0 }}>
                <BoundaryIcon kind={row.key.startsWith('site:') ? 'site' : 'app'} name={row.name} icon={row.icon} />
                <Typography fontWeight={600} noWrap title={row.name}>{row.name}</Typography>
            </Box>
            <Box sx={cellSx}>
                <DailyTime row={row} />
            </Box>
            <Typography
                variant="body2"
                noWrap
                color={row.clock ? 'primary.main' : 'text.secondary'}
                sx={{ ...cellSx, fontWeight: row.clock ? 600 : 400 }}
            >
                {row.session ?? 'No session timer'}{row.clock && ` ${row.clock}`}
            </Typography>
            <Typography variant="body2" color="text.secondary" noWrap sx={{ ...cellSx, [WIDE]: { pl: 0, textAlign: 'right' } }}>
                {row.opensLabel}
            </Typography>
            <ChevronRightRoundedIcon fontSize="small" sx={{ color: 'text.secondary', display: 'none', [WIDE]: { display: 'block' } }} />
        </Box>
    );
}

function DailyTime({ row }: { row: BoundaryStatusRow }) {
    if (!row.daily) return <Typography variant="body2" color="text.secondary">No daily limit</Typography>;
    const { leftSeconds, limitSeconds, usedSeconds } = row.daily;
    return (
        <>
            <Typography variant="body2" color="text.secondary" noWrap>
                {leftSeconds > 0
                    ? `${formatDuration(Math.ceil(leftSeconds))} left of ${formatDuration(limitSeconds)}`
                    : 'Done for today'}
            </Typography>
            <LinearProgress
                variant="determinate"
                value={Math.min(100, (usedSeconds / limitSeconds) * 100)}
                aria-label={`${row.name} daily time used`}
                sx={{ mt: 0.75, height: 6, borderRadius: 3 }}
            />
        </>
    );
}
