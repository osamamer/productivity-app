import { memo } from 'react';
import type { PathEdges, PathRoad } from '../../types/Path';
import { currentWeek } from './pathsSummary';
import { edgePath, SOMEDAY_Y, type RoadGeometry, type TimeScale, TODAY_Y, weekRow, BOTTOM_PAD } from './roadLayout';
import { centreDashOpacity, futureColor, wallStyle } from './roadStyle';
import { todayText, weekLabel } from './signalText';

interface Props {
    road: PathRoad;
    scale: TimeScale;
    geometry: RoadGeometry;
    edges: PathEdges;
    /** The future road is brighter below this height (the active milestone's ring). */
    brightUntil: number;
    /** How far the dotted today line runs across. */
    width: number;
    /** Unique per drawn road, for gradient and filter ids. */
    id: string;
}

const VOID_INK_FAINT = 'rgba(244,242,255,.3)';
// Wide faint strokes standing in for a blur: an SVG blur filter over a year of road is slow to paint while scrolling.
const GLOW_STROKES = [{ width: 12, opacity: 0.18 }, { width: 8, opacity: 0.25 }, { width: 4.5, opacity: 0.35 }];

/**
 * The road itself, shared by the Paths overview and the path builder: two dashed walls whose
 * colour follows each past week's strength, a white centre dash per week (hovering shows its
 * `data-tip`). The future stays muted, brighter up to `brightUntil`.
 */
export const RoadBody = memo(function RoadBody({ road, scale, geometry, edges, brightUntil, width, id }: Props) {
    const { path, weeks } = road;
    const height = scale.height;
    const offset = (y: number) => Math.max(0, Math.min(1, y / height)).toFixed(5);
    const muted = futureColor(path.color);
    const wallStops: [number, string, number][] = [
        [0, muted, 0.08], [SOMEDAY_Y, muted, 0.3], [brightUntil, muted, 0.55], [TODAY_Y, muted, 0.85],
    ];
    const glowStops: [number, string, number][] = [[0, muted, 0], [brightUntil, muted, 0.08], [TODAY_Y, muted, 0.16]];
    weeks.forEach((week, index) => {
        const row = weekRow(weeks.length - 1 - index);
        const style = wallStyle(week.strength, path.color, edges);
        wallStops.push([row.top, style.color, style.opacity], [row.bottom, style.color, style.opacity]);
        // One stop mid-week, so the glow fades between weeks instead of ending in a hard edge.
        glowStops.push([(row.top + row.bottom) / 2, style.color, style.glow]);
    });
    wallStops.sort((a, b) => a[0] - b[0]);
    glowStops.sort((a, b) => a[0] - b[0]);

    return (
        <>
            <defs>
                <linearGradient id={`wall-${id}`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={height}>
                    {wallStops.map(([y, color, opacity], index) => <stop key={index} offset={offset(y)} stopColor={color} stopOpacity={opacity} />)}
                </linearGradient>
                <linearGradient id={`glow-${id}`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={height}>
                    {glowStops.map(([y, color, opacity], index) => <stop key={index} offset={offset(y)} stopColor={color} stopOpacity={opacity} />)}
                </linearGradient>
            </defs>

            {weeks.map((week, index) => {
                const row = weekRow(weeks.length - 1 - index);
                const dash = edgePath(geometry, 0, row.top + 4, row.bottom - 4);
                return (
                    <g key={week.weekStart} className="path-week" data-tip={weekLabel(path, week)}>
                        <path className="path-week-dash" d={dash} fill="none" stroke="#FFFFFF" strokeWidth={2.4}
                              strokeLinecap="round" opacity={centreDashOpacity(week.strength)} />
                        <path d={dash} fill="none" stroke="transparent" strokeWidth={14} pointerEvents="stroke" />
                    </g>
                );
            })}

            {([-1, 1] as const).map(side => {
                const wall = edgePath(geometry, side, 0, height - BOTTOM_PAD);
                return (
                    <g key={side} pointerEvents="none">
                        {GLOW_STROKES.map(glow => (
                            <path key={glow.width} d={wall} fill="none" stroke={`url(#glow-${id})`} strokeWidth={glow.width} opacity={glow.opacity} />
                        ))}
                        <path d={wall} fill="none" stroke={`url(#wall-${id})`} strokeWidth={2.2} strokeDasharray="6 5" />
                    </g>
                );
            })}

            <line x1={0} x2={width} y1={TODAY_Y} y2={TODAY_Y} stroke={VOID_INK_FAINT} strokeDasharray="2 5" pointerEvents="none" />
        </>
    );
});

export const RoadTodayMarker = memo(function RoadTodayMarker({ road, geometry, id }: Pick<Props, 'road' | 'geometry' | 'id'>) {
    const { path } = road;
    const now = currentWeek(road);
    const strengthNow = now?.strength ?? 0;
    const todayColor = strengthNow > 0 ? path.color : VOID_INK_FAINT;
    const todayX = geometry.center(TODAY_Y);

    return (
        <>
            <defs>
                <radialGradient id={`dot-${id}`}>
                    <stop offset="0.3" stopColor={todayColor} stopOpacity={0.3} />
                    <stop offset="1" stopColor={todayColor} stopOpacity={0} />
                </radialGradient>
            </defs>
            {strengthNow >= 1 && <circle cx={todayX} cy={TODAY_Y} r={22} fill={`url(#dot-${id})`} pointerEvents="none" />}
            <circle className="path-today-dot" cx={todayX} cy={TODAY_Y} r={7} fill={todayColor}
                    data-tip={now && path.signal.inputs.length > 0 ? `Today · ${weekLabel(path, now)}` : 'Today · No progress data'} />
            <text x={todayX + geometry.width(TODAY_Y) / 2 + 6} y={TODAY_Y + 4} fontSize={11.5} fontWeight={800} fill={todayColor}>
                {todayText(path, now)}
            </text>
        </>
    );
});
