import { useCallback, useEffect, useRef, useState } from 'react';
import { Avatar, Box, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import LanguageRoundedIcon from '@mui/icons-material/LanguageRounded';
import { desktopTimeouts, type BoundaryCountdown, type DesktopTimeouts, type TimedApp } from '../../services/desktop';
import { countdownClock, countdownIcon, fractionLeft, secondsLeft, URGENT_SECONDS } from './countdownFormatting';

const RING_SIZE = 34;
const RING_STROKE = 2.5;
const ICON_SIZE = 22;
const TICK_MS = 1000;

interface CountdownState {
    countdowns: BoundaryCountdown[];
    apps: TimedApp[];
}

/** The shell's counters, refreshed whenever it reports a change. Empty outside the desktop app. */
function useCountdowns(timeouts: DesktopTimeouts | undefined): CountdownState {
    const [state, setState] = useState<CountdownState>({ countdowns: [], apps: [] });
    const latest = useRef({ request: 0 });

    const refresh = useCallback(async () => {
        if (!timeouts) return;
        const request = ++latest.current.request;
        try {
            const next = await timeouts.getState();
            if (request === latest.current.request) setState({ countdowns: next.countdowns ?? [], apps: next.apps });
        } catch (error) {
            console.error('Could not load boundary countdowns:', error);
        }
    }, [timeouts]);

    useEffect(() => {
        const requests = latest.current;
        void refresh();
        const unsubscribe = timeouts?.onStatusChange?.(() => void refresh());
        return () => {
            requests.request++;
            unsubscribe?.();
        };
    }, [refresh, timeouts]);
    return state;
}

/** Re-renders every second while there is something to count down. */
function useNow(active: boolean): number {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        if (!active) return;
        setNow(Date.now());
        const timer = window.setInterval(() => setNow(Date.now()), TICK_MS);
        return () => window.clearInterval(timer);
    }, [active]);
    return now;
}

function CountdownRow({ countdown, icon, now }: { countdown: BoundaryCountdown; icon: string | null; now: number }) {
    const theme = useTheme();
    const seconds = secondsLeft(countdown.deadline, now);
    const urgent = seconds <= URGENT_SECONDS;
    const color = urgent ? theme.palette.warning.main : theme.palette.primary.main;
    const radius = (RING_SIZE - RING_STROKE) / 2;
    const circumference = 2 * Math.PI * radius;
    const verb = countdown.action === 'minimize' ? 'minimizes' : 'closes';

    return (
        <Box
            role="timer"
            aria-label={`${countdown.name} ${verb} in ${countdownClock(seconds)}`}
            sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}
        >
            <Box sx={{ position: 'relative', width: RING_SIZE, height: RING_SIZE, flexShrink: 0 }}>
                <svg width={RING_SIZE} height={RING_SIZE} style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }} aria-hidden>
                    <circle cx={RING_SIZE / 2} cy={RING_SIZE / 2} r={radius} fill="none"
                            stroke={alpha(theme.palette.text.primary, 0.08)} strokeWidth={RING_STROKE} />
                    <circle cx={RING_SIZE / 2} cy={RING_SIZE / 2} r={radius} fill="none"
                            stroke={color} strokeWidth={RING_STROKE} strokeLinecap="round"
                            strokeDasharray={circumference}
                            strokeDashoffset={circumference * (1 - fractionLeft(seconds, countdown.totalSeconds))}
                            style={{ transition: 'stroke-dashoffset 1s linear, stroke 300ms ease' }} />
                </svg>
                <Avatar
                    variant="rounded"
                    src={icon ?? undefined}
                    alt=""
                    slotProps={{ img: { sx: { objectFit: 'contain' } } }}
                    sx={{
                        position: 'absolute',
                        top: (RING_SIZE - ICON_SIZE) / 2,
                        left: (RING_SIZE - ICON_SIZE) / 2,
                        width: ICON_SIZE,
                        height: ICON_SIZE,
                        borderRadius: 1,
                        bgcolor: 'transparent',
                        color: 'text.secondary',
                        fontSize: 12,
                    }}
                >
                    {icon ? null : countdown.name === 'Firefox' ? <LanguageRoundedIcon sx={{ fontSize: 16 }} /> : countdown.name.slice(0, 1)}
                </Avatar>
            </Box>
            <Box sx={{ minWidth: 0, lineHeight: 1 }}>
                <Typography noWrap sx={{ fontSize: '0.72rem', color: 'text.secondary', maxWidth: 140, lineHeight: 1.3 }}>
                    {countdown.name} {verb} in
                </Typography>
                <Typography sx={{
                    fontSize: '0.95rem',
                    fontWeight: 700,
                    fontVariantNumeric: 'tabular-nums',
                    lineHeight: 1.2,
                    color: urgent ? 'warning.main' : 'text.primary',
                    transition: 'color 300ms ease',
                }}>
                    {countdownClock(seconds)}
                </Typography>
            </Box>
        </Box>
    );
}

/**
 * Apps and Firefox closing soon, stacked in Home's bottom-left corner straight on the page, the
 * soonest nearest the corner. Zero height and sticky, so it floats while scrolling and pushes
 * nothing; place it last in a page that is at least as tall as the view.
 */
export function BoundaryCountdowns({ timeouts = desktopTimeouts }: { timeouts?: DesktopTimeouts }) {
    const { countdowns, apps } = useCountdowns(timeouts);
    const now = useNow(countdowns.length > 0);
    if (countdowns.length === 0) return null;

    return (
        <Box sx={{ mt: 'auto', position: 'sticky', bottom: 0, height: 0, zIndex: 5, pointerEvents: 'none' }}>
            <Box
                aria-label="Time left for boundaried apps"
                sx={{
                    position: 'absolute',
                    left: { xs: 12, sm: 20 },
                    bottom: { xs: 12, sm: 20 },
                    display: 'flex',
                    flexDirection: 'column-reverse',
                    gap: 1.25,
                }}
            >
                {countdowns.map(countdown => (
                    <CountdownRow key={countdown.key} countdown={countdown} icon={countdownIcon(countdown, apps)} now={now} />
                ))}
            </Box>
        </Box>
    );
}
