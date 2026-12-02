import { Box, Button } from '@mui/material';
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Milestone, PathRoad } from '../../../types/Path';
import { brightUntilY, checkpointMarks, milestoneMarks, nearRingLabel, paceMarks, stepLabelPlaces, type MilestoneMark } from '../milestoneLayout';
import { checkpointLabel, milestoneSubtitle, shortDate } from '../milestoneText';
import { RoadTooltip } from '../RoadTooltip';
import { useRoadTooltip } from '../useRoadTooltip';
import { RoadBody } from '../RoadBody';
import {
    BOTTOM_PAD, dateAtY, monthTicks, roadGeometry, roadPhase, SOMEDAY_Y, type TimeScale, TODAY_Y,
} from '../roadLayout';
import { FUTURE_GREY, mixHex, REINFORCE_LOW } from '../roadStyle';
import { VortexBackground } from '../VortexBackground';
import type { BuilderSelection } from './builderSelection';

interface Props {
    road: PathRoad;
    scale: TimeScale;
    selection: BuilderSelection;
    onSelect: (selection: BuilderSelection) => void;
    /** A click on the open road: a new destination on that day, or in Someday (null). */
    onAddDestination: (date: string | null) => void;
    onMoveDestination: (milestone: Milestone, date: string | null) => void;
    onMoveStep: (projectId: string, checkpointId: string, date: string) => void;
}

const WIDTH = 600;
const ROAD_X = 150;
const HIT_MARGIN = 28;
const VOID_INK = '#F4F2FF';
const VOID_MUTED = 'rgba(244,242,255,0.55)';
const DATE_LABEL: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' };

type Drag = { kind: 'destination' | 'step'; id: string; projectId: string; date: string | null; moved: boolean };

function longDate(date: string): string {
    return new Date(`${date}T12:00:00`).toLocaleDateString('en-US', DATE_LABEL);
}

/**
 * The path builder's road: the same road as the Paths page, made editable. Clicking the open
 * future road adds a destination there; rings and step ticks can be dragged to new dates.
 */
export function BuilderRoad({ road, scale, selection, onSelect, onAddDestination, onMoveDestination, onMoveStep }: Props) {
    const svgRef = useRef<SVGSVGElement>(null);
    const scrollerRef = useRef<HTMLDivElement>(null);
    const [ghostY, setGhostY] = useState<number | null>(null);
    const [drag, setDrag] = useState<Drag | null>(null);
    const tooltip = useRoadTooltip();
    const { path } = road;
    const geometry = useMemo(() => {
        const base = roadGeometry(roadPhase(path.id), true);
        return { width: base.width, center: (y: number) => base.center(y) + ROAD_X };
    }, [path.id]);

    // While dragging, lay the road out as if the dragged item already had its new date.
    const milestones = useMemo(() => {
        if (!drag) return road.milestones;
        return road.milestones.map(milestone => {
            if (drag.kind === 'destination' && milestone.id === drag.id) return { ...milestone, targetDate: drag.date };
            if (drag.kind === 'step') {
                return { ...milestone, checkpoints: milestone.checkpoints.map(checkpoint =>
                    checkpoint.id === drag.id ? { ...checkpoint, targetDate: drag.date } : checkpoint) };
            }
            return milestone;
        });
    }, [road.milestones, drag]);
    const rings = milestoneMarks(milestones, scale);
    const ticks = checkpointMarks(milestones, scale);
    const paces = drag ? [] : paceMarks(milestones, scale);
    const labelPlaces = stepLabelPlaces(ticks.map(tick => ({ id: tick.checkpoint.id, y: tick.y })), rings.map(ring => ring.y));
    const height = scale.height;

    useLayoutEffect(() => {
        const scroller = scrollerRef.current;
        if (scroller) scroller.scrollTop = TODAY_Y - scroller.clientHeight * 0.72;
    }, []);

    const pointY = (event: PointerEvent | React.MouseEvent) => {
        const box = svgRef.current?.getBoundingClientRect();
        return box && box.height > 0 ? (event.clientY - box.top) * (height / box.height) : event.clientY;
    };

    const hitArea = useMemo(() => {
        const points: string[] = [];
        for (let y = SOMEDAY_Y - 60; y <= TODAY_Y - 6; y += 6) points.push(`${geometry.center(Math.max(y, 0)) - Math.max(geometry.width(Math.max(y, 1)) / 2, 6) - HIT_MARGIN} ${y}`);
        for (let y = TODAY_Y - 6; y >= SOMEDAY_Y - 60; y -= 6) points.push(`${geometry.center(Math.max(y, 0)) + Math.max(geometry.width(Math.max(y, 1)) / 2, 6) + HIT_MARGIN} ${y}`);
        return `M${points.join('L')}Z`;
    }, [geometry]);

    const startDrag = (event: PointerEvent, next: Omit<Drag, 'moved'>) => {
        event.stopPropagation();
        svgRef.current?.setPointerCapture?.(event.pointerId);
        setDrag({ ...next, moved: false });
    };

    const moveDrag = (event: PointerEvent) => {
        if (!drag) {
            const target = event.target as Element;
            setGhostY(target.getAttribute('data-road-hit') ? pointY(event) : null);
            tooltip.show(event);
            return;
        }
        tooltip.hide();
        const min = drag.kind === 'step' ? SOMEDAY_Y : SOMEDAY_Y - 40;
        const y = Math.max(min, Math.min(height - BOTTOM_PAD, pointY(event)));
        const date = dateAtY(scale, y);
        if (date !== drag.date) setDrag({ ...drag, date, moved: true });
    };

    const endDrag = () => {
        if (!drag) return;
        const finished = drag;
        setDrag(null);
        if (!finished.moved) {
            const milestone = road.milestones.find(item => item.projectId === finished.projectId);
            onSelect(finished.kind === 'destination'
                ? { kind: 'destination', id: finished.id }
                : { kind: 'step', id: finished.id, destinationId: milestone?.id ?? '' });
            return;
        }
        if (finished.kind === 'destination') {
            const milestone = road.milestones.find(item => item.id === finished.id);
            if (milestone) onMoveDestination(milestone, finished.date);
        } else if (finished.date) {
            onMoveStep(finished.projectId, finished.id, finished.date);
        }
    };

    const keySelect = (event: KeyboardEvent, next: BuilderSelection) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        onSelect(next);
    };

    const ringLabel = (mark: MilestoneMark) => mark.kind === 'active' && !drag
        ? `Heading here · ${milestoneSubtitle(mark.milestone)}`
        : drag?.id === mark.milestone.id
            ? (mark.milestone.targetDate ? longDate(mark.milestone.targetDate) : 'Someday')
            : milestoneSubtitle(mark.milestone);
    const ghostDate = ghostY === null ? null : dateAtY(scale, ghostY);

    return (
        <Box sx={{ position: 'relative', borderRadius: 4, overflow: 'hidden', background: '#050507', color: VOID_INK, isolation: 'isolate' }}>
            <VortexBackground />
            <Box ref={scrollerRef} data-testid="builder-road" onScroll={tooltip.hide}
                 sx={{ height: { xs: 520, md: 'min(760px, calc(100vh - 250px))' }, minHeight: 460, overflow: 'auto', overscrollBehavior: 'contain', scrollbarColor: 'rgba(255,255,255,.22) transparent' }}>
                <svg ref={svgRef} width={WIDTH} height={height} viewBox={`0 0 ${WIDTH} ${height}`} role="img" aria-label={`${path.name} road`}
                     style={{ display: 'block', margin: '0 auto', touchAction: drag ? 'none' : 'auto' }}
                     onPointerMove={moveDrag} onPointerUp={endDrag} onPointerLeave={() => { setGhostY(null); tooltip.hide(); }}>
                    {monthTicks(scale).map(tick => (
                        <g key={tick.y} pointerEvents="none">
                            <line x1={56} x2={68} y1={tick.y} y2={tick.y} stroke="rgba(244,242,255,0.14)" />
                            <text x={14} y={tick.labelY + 4} fontSize={10.5} fontWeight={tick.yearStart ? 800 : 500} fill={tick.yearStart ? VOID_INK : VOID_MUTED}>{tick.label}</text>
                        </g>
                    ))}
                    <text x={14} y={SOMEDAY_Y - 120} fontSize={10.5} letterSpacing=".08em" fill={VOID_MUTED} pointerEvents="none">SOMEDAY</text>
                    <rect x={6} y={TODAY_Y - 11} width={54} height={22} rx={11} fill="rgba(244,242,255,.1)" pointerEvents="none" />
                    <text x={33} y={TODAY_Y + 4} fontSize={11} fontWeight={800} textAnchor="middle" fill={VOID_INK} pointerEvents="none">Today</text>

                    <path d={hitArea} fill="transparent" data-road-hit="true" style={{ cursor: 'pointer' }}
                          onClick={event => onAddDestination(dateAtY(scale, pointY(event)))}>
                        <title>Add a destination here</title>
                    </path>

                    {/* Week dashes carry their hover labels; the walls and today line ignore the pointer. */}
                    <g>
                        <RoadBody road={{ ...road, milestones }} scale={scale} geometry={geometry} edges="FOLLOW_WEEKS"
                                  brightUntil={brightUntilY(rings)} width={WIDTH} id={`builder-${path.id}`} />
                    </g>

                    {ticks.map(({ checkpoint, milestone, y }) => {
                        const x = geometry.center(y);
                        const half = geometry.width(y) / 2;
                        const selected = selection.kind === 'step' && selection.id === checkpoint.id;
                        // While dragging, its label follows the tick so the new date stays readable.
                        const labelY = drag?.id === checkpoint.id ? y : labelPlaces.get(checkpoint.id) ?? null;
                        const next: BuilderSelection = { kind: 'step', id: checkpoint.id, destinationId: milestone.id };
                        return (
                            <g key={checkpoint.id} role="button" tabIndex={0} aria-label={`Step ${checkpoint.name}`} className="builder-step" data-tip={checkpointLabel(checkpoint)}
                               style={{ cursor: 'grab' }} onKeyDown={event => keySelect(event, next)}
                               onPointerDown={event => startDrag(event, { kind: 'step', id: checkpoint.id, projectId: checkpoint.projectId, date: checkpoint.targetDate })}>
                                <line x1={x - half - 8} x2={x + half + 8} y1={y} y2={y} stroke="transparent" strokeWidth={14} />
                                <line x1={x - half + 3} x2={x + half - 3} y1={y} y2={y} stroke={selected ? VOID_INK : mixHex(path.color, FUTURE_GREY, 0.55)}
                                      strokeWidth={selected ? 2.6 : 1.6} opacity={checkpoint.reachedOn ? 0.55 : 1} />
                                {labelY !== null && (
                                    <text x={x + half + 12} y={labelY + 4} fontSize={11} fontWeight={selected ? 700 : 500} fill={selected ? VOID_INK : VOID_MUTED}>
                                        {checkpoint.reachedOn ? '✓ ' : ''}{checkpoint.name} · {drag?.id === checkpoint.id && checkpoint.targetDate ? longDate(checkpoint.targetDate) : checkpoint.targetDate ? shortDate(checkpoint.targetDate) : ''}
                                    </text>
                                )}
                            </g>
                        );
                    })}

                    {rings.map(mark => {
                        const x = geometry.center(mark.y);
                        const half = geometry.width(mark.y) / 2 + 8;
                        const selected = selection.kind === 'destination' && selection.id === mark.milestone.id;
                        const strong = mark.kind === 'active' || mark.kind === 'done' || selected;
                        const stroke = selected ? VOID_INK : mark.kind === 'done' ? path.color : mixHex(path.color, FUTURE_GREY, mark.kind === 'active' ? 0.6 : 0.3);
                        const opacity = strong ? 1 : mark.kind === 'someday' ? 0.6 : 0.8;
                        const next: BuilderSelection = { kind: 'destination', id: mark.milestone.id };
                        return (
                            <g key={mark.milestone.id} role="button" tabIndex={0} aria-label={`Destination ${mark.milestone.name}`} className="builder-destination"
                               opacity={opacity} style={{ cursor: mark.kind === 'done' ? 'pointer' : 'grab' }} onKeyDown={event => keySelect(event, next)}
                               onPointerDown={event => mark.kind === 'done'
                                   ? (event.stopPropagation(), onSelect(next))
                                   : startDrag(event, { kind: 'destination', id: mark.milestone.id, projectId: mark.milestone.projectId, date: mark.milestone.targetDate })}>
                                {selected && <ellipse cx={x} cy={mark.y} rx={half + 7} ry={Math.max(9, half * 0.4)} fill={path.color} opacity={0.14} />}
                                <ellipse cx={x} cy={mark.y} rx={half + 10} ry={Math.max(12, half * 0.45)} fill="transparent" />
                                <ellipse cx={x} cy={mark.y} rx={half} ry={Math.max(3, half * 0.28)} fill="none" stroke={stroke} strokeWidth={strong ? 2.6 : 1.6} />
                                <text x={x + half + 14} y={mark.y - 2} fontSize={12.5} fontWeight={700} fill={VOID_INK}>
                                    {mark.kind === 'done' ? '✓ ' : ''}{mark.milestone.name}
                                </text>
                                <text x={x + half + 14} y={mark.y + 12} fontSize={10.5} fill={VOID_MUTED}>{ringLabel(mark)}</text>
                            </g>
                        );
                    })}

                    {paces.map(mark => {
                        const x = geometry.center(mark.y);
                        return (
                            <g key={mark.key} data-tip={`${mark.name} at recent pace · ${shortDate(mark.projectedOn)}`}>
                                <circle cx={x} cy={mark.y} r={9} fill="transparent" />
                                <circle cx={x} cy={mark.y} r={4} fill="#050507" stroke={REINFORCE_LOW} strokeWidth={1.8} />
                                {mark.milestone && !nearRingLabel(mark.y, rings.map(ring => ring.y)) && <text x={x + 14} y={mark.y + 4} fontSize={10.5} fill={REINFORCE_LOW}>at recent pace · {shortDate(mark.projectedOn)}</text>}
                            </g>
                        );
                    })}

                    {ghostY !== null && !drag && (
                        <g pointerEvents="none" data-testid="destination-ghost">
                            <ellipse cx={geometry.center(ghostY)} cy={ghostY} rx={geometry.width(Math.max(ghostY, 1)) / 2 + 8}
                                     ry={Math.max(3, (geometry.width(Math.max(ghostY, 1)) / 2 + 8) * 0.28)} fill="none" stroke={path.color} strokeWidth={1.6} strokeDasharray="4 4" />
                            <text x={geometry.center(ghostY) + geometry.width(Math.max(ghostY, 1)) / 2 + 22} y={ghostY + 4} fontSize={11.5} fontWeight={700} fill={path.color}>
                                Add a destination · {ghostDate ? longDate(ghostDate) : 'Someday'}
                            </text>
                        </g>
                    )}
                </svg>
            </Box>
            <Box sx={{ position: 'absolute', left: 14, bottom: 14, fontSize: '0.72rem', color: VOID_MUTED, background: 'rgba(244,242,255,.06)',
                border: '1px solid rgba(244,242,255,0.14)', px: 1.25, py: 0.6, borderRadius: 999, pointerEvents: 'none' }}>
                Click the road to add a destination · drag rings and ticks to move them
            </Box>
            <RoadTooltip tip={tooltip.tip} />
            <Button size="small" onClick={() => scrollerRef.current?.scrollTo?.({ top: TODAY_Y - (scrollerRef.current?.clientHeight ?? 0) * 0.72, behavior: 'smooth' })}
                    sx={{ position: 'absolute', right: 14, bottom: 14, color: VOID_INK, fontWeight: 700, borderRadius: 999, textTransform: 'none', px: 1.5,
                        background: 'rgba(244,242,255,.1)', border: '1px solid rgba(244,242,255,0.14)', '&:hover': { background: 'rgba(244,242,255,.18)' } }}>
                Today
            </Button>
        </Box>
    );
}
