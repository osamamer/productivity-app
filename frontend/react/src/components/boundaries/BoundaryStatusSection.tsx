import { useEffect, useMemo, useState } from 'react';
import { Avatar, Box, LinearProgress, Paper, Typography } from '@mui/material';
import InsightsRoundedIcon from '@mui/icons-material/InsightsRounded';
import LanguageRoundedIcon from '@mui/icons-material/LanguageRounded';
import type { TimeoutState } from '../../services/desktop';
import { BoundarySectionHeader } from './BoundarySection';
import { sectionPaperSx } from './boundaryStyles';
import { boundaryStatusRows, type BoundaryStatusRow } from './boundaryStatus';
import { formatDuration } from './boundaryText';

const TICK_MS = 1000;
// The side navigation takes a varying share of the window, so columns depend on the list's own width.
const WIDE = '@container (min-width: 760px)';
// Rows share the list's columns (subgrid), so each column lines up whatever its text says.
const STATUS_COLUMNS = 'minmax(0, 1.3fr) minmax(0, 1.3fr) minmax(180px, 1fr) minmax(80px, max-content)';
const ICON_SIZE = 30;
const ICON_GAP = 12;
// Narrow rows stack under the name instead of under the icon.
const cellSx = { minWidth: 0, pl: `${ICON_SIZE + ICON_GAP}px`, [WIDE]: { pl: 0 } } as const;

/** Where every limited app and site stands today: time left, the running session, opens. */
export function BoundaryStatusSection({ state }: { state: TimeoutState }) {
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
                    {rows.map(row => <StatusRow key={row.key} row={row} />)}
                </Box>
            </Box>
        </Paper>
    );
}

function StatusRow({ row }: { row: BoundaryStatusRow }) {
    return (
        <Box
            component="li"
            aria-label={row.name}
            sx={{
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
                <Avatar variant="rounded" src={row.icon ?? undefined} alt="" sx={{ width: ICON_SIZE, height: ICON_SIZE, bgcolor: 'action.hover', color: 'text.secondary', fontSize: 14, borderRadius: 1.5 }}>
                    {row.key.startsWith('site:') ? <LanguageRoundedIcon fontSize="small" /> : row.name.slice(0, 1)}
                </Avatar>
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
