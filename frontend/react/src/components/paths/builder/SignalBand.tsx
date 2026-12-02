import AddRoundedIcon from '@mui/icons-material/AddRounded';
import { Box, Button, Typography } from '@mui/material';
import type { KeyboardEvent } from 'react';
import type { PathRoad } from '../../../types/Path';
import { recentStrength } from '../pathsSummary';
import { REINFORCE_LOW, reinforcementColor } from '../roadStyle';
import { targetSummary } from '../signalText';
import {
    inputColors, MERGE_Y, recentInputScores, signalBeam, SOURCE_Y, sourceXs, streamPath, STREAMS_HEIGHT,
} from '../signalStreams';

export interface SignalBandProps {
    road: PathRoad;
    /** The road's drawn width, and where across it the road's far end is: the streams meet there. */
    width: number;
    mergeX: number;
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
// Wide faint strokes instead of a blur filter, which would be repainted on every frame of the flow.
const STREAM_GLOW = [{ spread: 14, opacity: 0.1 }, { spread: 7, opacity: 0.16 }, { spread: 1, opacity: 0.25 }];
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
 * merging into the beam that runs into the top of the road. The beam's colour blends the inputs', led by the
 * strongest. Clicking a stream's source opens its editor; adding one leaves a dashed stream that
 * stays until it is set up.
 */
export function SignalBand({ road, width, mergeX, pending, editing, onAdd, onOpen }: SignalBandProps) {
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
    const xs = sourceXs(streams.length, width, mergeX);
    const signal = recentStrength(road.weeks);
    const beam = signalBeam(road);
    const weakest = path.signal.combineMethod === 'WEAKEST' && inputs.length > 1 ? scores.indexOf(Math.min(...scores)) : -1;
    const keyOpen = (event: KeyboardEvent, index: number | null) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        onOpen(index, event.currentTarget);
    };

    return (
        <Box component="section" aria-label="Signal">
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '8px 14px', alignItems: 'center', px: 1.75, py: 1.25 }}>
                <Box sx={{ minWidth: 0, flex: '1 1 200px' }}>
                    <Typography variant="body2" fontWeight={700}>Signal</Typography>
                    <Typography variant="caption" sx={{ color: VOID_MUTED }}>
                        {inputs.length ? 'Each input is a stream; together they light the road' : 'Add the stats that show you’re on this path'}
                    </Typography>
                </Box>
                {inputs.length > 0 && (
                    <Box component="span" title="Last 4 weeks" sx={{ fontSize: '0.72rem', fontWeight: 800, px: 1.1, py: 0.4, borderRadius: 999,
                        color: '#0b0c10', background: reinforcementColor(signal) ?? 'rgba(244,242,255,.35)' }}>
                        Last 4 weeks · {percent(signal)}
                    </Box>
                )}
                <Button size="small" startIcon={<AddRoundedIcon />} onClick={onAdd} disabled={pending}
                        sx={{ textTransform: 'none', fontWeight: 600, color: VOID_INK, border: '1px dashed rgba(244,242,255,.3)', borderRadius: 2.5, px: 1.25,
                            '&:hover': { background: 'rgba(244,242,255,.08)' }, '&.Mui-disabled': { color: 'rgba(244,242,255,.35)' } }}>
                    Add a signal input
                </Button>
            </Box>
            {/* Its own layer, so the flowing streams never repaint the road below. */}
            <Box sx={{
                width, height: STREAMS_HEIGHT, willChange: 'transform',
                '@keyframes signalFlow': { to: { strokeDashoffset: -28 } },
                '& .signal-flow': { animation: 'signalFlow 1.6s linear infinite' },
                '& .signal-source': { cursor: 'pointer', outline: 'none' },
                '& .signal-source:focus-visible .signal-node': { strokeWidth: 3.5 },
                '@media (prefers-reduced-motion: reduce)': { '& .signal-flow': { animation: 'none' } },
            }}>
                <svg viewBox={`0 0 ${width} ${STREAMS_HEIGHT}`} width={width} height={STREAMS_HEIGHT} role="img" aria-label={`${path.name} signal`} style={{ display: 'block' }}>
                    <defs>
                        <radialGradient id={`merge-${path.id}`}>
                            <stop offset="0" stopColor={beam.color} stopOpacity={0.3 + 0.6 * beam.lit} />
                            <stop offset="1" stopColor={beam.color} stopOpacity={0} />
                        </radialGradient>
                    </defs>

                    {streams.length === 0 && (
                        <text x={mergeX} y={SOURCE_Y} textAnchor="middle" fontSize={13} fill={VOID_MUTED}>
                            No signal inputs yet. Each one you add flows into the road.
                        </text>
                    )}

                    {streams.map((stream, position) => {
                        const x = xs[position];
                        const d = streamPath(x, mergeX);
                        const waiting = stream.index === null;
                        const selected = waiting ? editing === 'new' : editing === stream.index;
                        return (
                            <g key={stream.key}>
                                {STREAM_GLOW.map(glow => (
                                    <path key={glow.spread} d={d} fill="none" stroke={stream.color} strokeWidth={3 + glow.spread + 9 * stream.strength}
                                          opacity={glow.opacity * (waiting ? 0.5 : 0.5 + 0.5 * stream.strength)} />
                                ))}
                                <path d={d} fill="none" stroke={stream.color} strokeWidth={1.5 + 3 * stream.strength} strokeLinecap="round"
                                      opacity={waiting ? 0.55 : 0.45 + 0.55 * stream.strength} strokeDasharray={waiting ? '4 8' : '12 16'}
                                      className={waiting ? undefined : 'signal-flow'} />
                                {position === weakest && (
                                    <text x={(x + mergeX) / 2 + (x < mergeX ? -16 : 16)} y={(SOURCE_Y + MERGE_Y) / 2 + 26}
                                          textAnchor={x < mergeX ? 'end' : 'start'} fontSize={10.5} fill={REINFORCE_LOW}>limits the signal</text>
                                )}
                                <g role="button" tabIndex={0} aria-label={waiting ? 'Set up the new signal input' : `Edit ${stream.name}`}
                                   aria-pressed={selected} className="signal-source" data-signal-source={stream.index ?? 'new'}
                                   onClick={event => onOpen(stream.index, event.currentTarget)} onKeyDown={event => keyOpen(event, stream.index)}>
                                    <circle cx={x} cy={SOURCE_Y} r={22} fill="transparent" />
                                    {selected && <circle cx={x} cy={SOURCE_Y} r={19} fill="none" stroke={stream.color} strokeWidth={1.2} opacity={0.6} />}
                                    <circle className="signal-node" cx={x} cy={SOURCE_Y} r={13} fill="#0d0b16" stroke={stream.color} strokeWidth={2} />
                                    <circle cx={x} cy={SOURCE_Y} r={3 + 5 * stream.strength} fill={stream.color} opacity={waiting ? 0.5 : 1} />
                                    <text x={x} y={SOURCE_Y - 42} textAnchor="middle" fontSize={12.5} fontWeight={700} fill={VOID_INK}>{stream.name}</text>
                                    <text x={x} y={SOURCE_Y - 26} textAnchor="middle" fontSize={10.5} fill={VOID_MUTED}>{stream.detail}</text>
                                </g>
                            </g>
                        );
                    })}

                    {inputs.length > 0 && (
                        <g>
                            <line x1={mergeX} x2={mergeX} y1={MERGE_Y} y2={STREAMS_HEIGHT} stroke={beam.color} strokeWidth={2 + 3 * beam.lit} opacity={0.3 + 0.7 * beam.lit} />
                            <circle cx={mergeX} cy={MERGE_Y} r={14 + 22 * beam.lit} fill={`url(#merge-${path.id})`} />
                            <text x={mergeX + 44} y={MERGE_Y + 18} fontSize={12.5} fontWeight={700} fill={VOID_INK}>Signal · {percent(signal)}</text>
                            <text x={mergeX + 44} y={MERGE_Y + 34} fontSize={10.5} fill={VOID_MUTED}>
                                {inputs.length > 1 ? MERGE_TEXT[path.signal.combineMethod] : 'lights the road below'}
                            </text>
                        </g>
                    )}
                </svg>
            </Box>
        </Box>
    );
}
