import AddRoundedIcon from '@mui/icons-material/AddRounded';
import { Box, Button, Paper, Typography } from '@mui/material';
import type { KeyboardEvent } from 'react';
import type { PathRoad } from '../../../types/Path';
import { recentStrength } from '../pathsSummary';
import { REINFORCE_LOW, reinforcementColor } from '../roadStyle';
import { targetSummary } from '../signalText';
import {
    blendColors, inputColors, MERGE, recentInputScores, SOURCE_Y, sourceXs, streamPath, STREAMS_HEIGHT, STREAMS_WIDTH,
} from '../signalStreams';

interface Props {
    road: PathRoad;
    /** A new input waits as a dashed stream until it is saved or removed. */
    pending: boolean;
    /** The input whose editor is open: its index, 'new' for the placeholder, or null. */
    editing: number | 'new' | null;
    onAdd: () => void;
    /** Opens the editor for an input (null for the placeholder) on its source. */
    onOpen: (index: number | null, anchor: Element) => void;
}

const VOID_INK = '#F4F2FF';
const VOID_MUTED = 'rgba(244,242,255,0.55)';
const MERGE_TEXT = {
    AVERAGE: 'the streams blend',
    WEAKEST: 'the dimmest stream sets the beam',
    ALL_MET: 'lights fully only when every stream is met',
} as const;

interface Stream {
    key: string;
    name: string;
    detail: string;
    color: string;
    strength: number;
    index: number | null;
}

const percent = (value: number) => `${Math.round(value * 100)}%`;

/**
 * The path's signal: each signal input is a stream, as wide and bright as its last four weeks,
 * merging into the beam that lights the road. The beam's colour blends the inputs', led by the
 * strongest. Clicking a stream's source opens its editor; adding one leaves a dashed stream that
 * stays until it is set up.
 */
export function SignalBand({ road, pending, editing, onAdd, onOpen }: Props) {
    const { path } = road;
    const inputs = path.signal.inputs;
    const scores = recentInputScores(road);
    const colors = inputColors(path.color, inputs.length + 1);
    const streams: Stream[] = inputs.map((input, index) => ({
        key: input.id,
        name: input.statName ?? 'Deleted stat',
        detail: `${targetSummary(input)} · ${percent(scores[index])}`,
        color: colors[index],
        strength: scores[index],
        index,
    }));
    if (pending) streams.push({ key: 'new', name: 'New input', detail: editing === 'new' ? 'setting up…' : 'click to set up', color: colors[inputs.length], strength: 0, index: null });
    const xs = sourceXs(streams.length);
    const signal = recentStrength(road.weeks);
    const lit = inputs.length ? Math.min(1, signal) : 0;
    const beam = blendColors(colors.slice(0, inputs.length), scores);
    const weakest = path.signal.combineMethod === 'WEAKEST' && inputs.length > 1 ? scores.indexOf(Math.min(...scores)) : -1;
    const keyOpen = (event: KeyboardEvent, index: number | null) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        onOpen(index, event.currentTarget);
    };

    return (
        <Paper variant="outlined" component="section" aria-label="Signal" sx={{ borderRadius: 3.5, overflow: 'hidden' }}>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '8px 14px', alignItems: 'center', px: 1.75, py: 1.25 }}>
                <Box sx={{ minWidth: 0, flex: '1 1 240px' }}>
                    <Typography variant="body2" fontWeight={700}>Signal</Typography>
                    <Typography variant="caption" color="text.secondary">
                        {inputs.length ? 'Each input is a stream; together they light the road' : 'Add the stats that show you’re on this path'}
                    </Typography>
                </Box>
                {inputs.length > 0 && (
                    <Box component="span" title="Last 4 weeks" sx={{ fontSize: '0.72rem', fontWeight: 800, px: 1.1, py: 0.4, borderRadius: 999,
                        color: '#0b0c10', background: reinforcementColor(signal) ?? 'rgba(128,128,128,.25)' }}>
                        Last 4 weeks · {percent(signal)}
                    </Box>
                )}
                <Button size="small" startIcon={<AddRoundedIcon />} onClick={onAdd} disabled={pending}
                        sx={{ textTransform: 'none', fontWeight: 600, border: 1, borderStyle: 'dashed', borderColor: 'divider', borderRadius: 2.5, px: 1.25 }}>
                    Add a signal input
                </Button>
            </Box>
            <Box sx={{
                background: 'radial-gradient(120% 120% at 50% 0%, #191530 0%, #0a0912 45%, #030304 100%)',
                '@keyframes signalFlow': { to: { strokeDashoffset: -28 } },
                '& .signal-flow': { animation: 'signalFlow 1.6s linear infinite' },
                '& .signal-source': { cursor: 'pointer', outline: 'none' },
                '& .signal-source:focus-visible .signal-node': { strokeWidth: 3.5 },
                '@media (prefers-reduced-motion: reduce)': { '& .signal-flow': { animation: 'none' } },
            }}>
                <svg viewBox={`0 0 ${STREAMS_WIDTH} ${STREAMS_HEIGHT}`} width="100%" role="img" aria-label={`${path.name} signal`} style={{ display: 'block' }}>
                    <defs>
                        <filter id={`stream-blur-${path.id}`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="7" /></filter>
                        <linearGradient id={`beam-${path.id}`} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0" stopColor={beam} stopOpacity={0.35 + 0.65 * lit} />
                            <stop offset="1" stopColor={beam} stopOpacity={0.12 + 0.45 * lit} />
                        </linearGradient>
                    </defs>

                    {streams.length === 0 && (
                        <text x={MERGE.x} y={SOURCE_Y} textAnchor="middle" fontSize={13} fill={VOID_MUTED}>
                            No signal inputs yet. Each one you add flows into the road.
                        </text>
                    )}

                    {streams.map((stream, position) => {
                        const x = xs[position];
                        const d = streamPath(x);
                        const pending = stream.index === null;
                        const selected = pending && stream.index === null ? editing === 'new' : editing === stream.index;
                        return (
                            <g key={stream.key}>
                                <path d={d} fill="none" stroke={stream.color} strokeWidth={3 + 9 * stream.strength}
                                      opacity={pending ? 0.2 : 0.18 + 0.25 * stream.strength} filter={`url(#stream-blur-${path.id})`} />
                                <path d={d} fill="none" stroke={stream.color} strokeWidth={1.5 + 3 * stream.strength} strokeLinecap="round"
                                      opacity={pending ? 0.55 : 0.45 + 0.55 * stream.strength} strokeDasharray={pending ? '4 8' : '12 16'}
                                      className={pending ? undefined : 'signal-flow'} />
                                {position === weakest && (
                                    <text x={(x + MERGE.x) / 2 + (x < MERGE.x ? -16 : 16)} y={(SOURCE_Y + MERGE.y) / 2 + 26}
                                          textAnchor={x < MERGE.x ? 'end' : 'start'} fontSize={10.5} fill={REINFORCE_LOW}>limits the signal</text>
                                )}
                                <g role="button" tabIndex={0} aria-label={pending && stream.index === null ? 'Set up the new signal input' : `Edit ${stream.name}`}
                                   aria-pressed={selected} className="signal-source" data-signal-source={stream.index ?? 'new'}
                                   onClick={event => onOpen(stream.index, event.currentTarget)} onKeyDown={event => keyOpen(event, stream.index)}>
                                    <circle cx={x} cy={SOURCE_Y} r={22} fill="transparent" />
                                    {selected && <circle cx={x} cy={SOURCE_Y} r={19} fill="none" stroke={stream.color} strokeWidth={1.2} opacity={0.6} />}
                                    <circle className="signal-node" cx={x} cy={SOURCE_Y} r={13} fill="#0d0b16" stroke={stream.color} strokeWidth={2} />
                                    <circle cx={x} cy={SOURCE_Y} r={3 + 5 * stream.strength} fill={stream.color} opacity={pending ? 0.5 : 1} />
                                    <text x={x} y={SOURCE_Y - 44} textAnchor="middle" fontSize={12.5} fontWeight={700} fill={VOID_INK}>{stream.name}</text>
                                    <text x={x} y={SOURCE_Y - 28} textAnchor="middle" fontSize={10.5} fill={VOID_MUTED}>{stream.detail}</text>
                                </g>
                            </g>
                        );
                    })}

                    <circle cx={MERGE.x} cy={MERGE.y} r={10 + 18 * lit} fill={beam} opacity={inputs.length ? 0.2 + 0.4 * lit : 0} filter={`url(#stream-blur-${path.id})`} />
                    <path d={`M${MERGE.x - 6} ${MERGE.y} L${MERGE.x - 22} ${STREAMS_HEIGHT} L${MERGE.x + 22} ${STREAMS_HEIGHT} L${MERGE.x + 6} ${MERGE.y} Z`}
                          fill={`url(#beam-${path.id})`} opacity={inputs.length ? 1 : 0.15} />
                    {([-1, 1] as const).map(side => (
                        <path key={side} d={`M${MERGE.x + side * 52} ${MERGE.y + 18} L${MERGE.x + side * 70} ${STREAMS_HEIGHT}`}
                              stroke={path.color} strokeWidth={2.2} strokeDasharray="6 5" opacity={0.3 + 0.7 * lit} />
                    ))}
                    {inputs.length > 0 && (
                        <g>
                            <text x={MERGE.x + 92} y={MERGE.y + 26} fontSize={12.5} fontWeight={700} fill={VOID_INK}>Signal · {percent(signal)}</text>
                            <text x={MERGE.x + 92} y={MERGE.y + 42} fontSize={10.5} fill={VOID_MUTED}>
                                {inputs.length > 1 ? MERGE_TEXT[path.signal.combineMethod] : 'lights the road below'}
                            </text>
                        </g>
                    )}
                </svg>
            </Box>
        </Paper>
    );
}
