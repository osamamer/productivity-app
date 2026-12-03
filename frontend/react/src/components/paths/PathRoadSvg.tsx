import { memo, useId } from 'react';
import type { KeyboardEvent } from 'react';
import type { Milestone, PathEdges, PathRoad, PathShape } from '../../types/Path';
import { brightUntilY, checkpointMarks, milestoneMarks, nearRingLabel, paceMarks, type MilestoneMark } from './milestoneLayout';
import { checkpointLabel, milestoneSubtitle, shortDate } from './milestoneText';
import { RoadBody, RoadTodayMarker } from './RoadBody';
import { CENTER_X, COLUMN_WIDTH, roadGeometry, roadPhase, type RoadGeometry, type TimeScale } from './roadLayout';
import { FUTURE_GREY, mixHex, REINFORCE_LOW } from './roadStyle';

interface Props {
    road: PathRoad;
    scale: TimeScale;
    shape: PathShape;
    edges: PathEdges;
    onOpenMilestone: (milestone: Milestone) => void;
}

/** A milestone's name beside its ring, on whichever side the road curves away from. */
function RingLabel({ geometry, mark, ringHalfWidth }: { geometry: RoadGeometry; mark: MilestoneMark; ringHalfWidth: number }) {
    const x = geometry.center(mark.y);
    const left = x > CENTER_X + 4;
    const textX = left ? x - ringHalfWidth - 6 : x + ringHalfWidth + 6;
    const opacity = ringOpacity(mark);
    const name = `${mark.kind === 'done' ? '✓ ' : ''}${mark.milestone.name}`;
    return (
        <g opacity={opacity}>
            <text x={textX} y={mark.y - 2} fontSize={mark.kind === 'someday' ? 11 : 12} fontWeight={700}
                  textAnchor={left ? 'end' : 'start'} fill="#F4F2FF">{name}</text>
            <text x={textX} y={mark.y + 11} fontSize={10.5} textAnchor={left ? 'end' : 'start'}
                  fill="rgba(244,242,255,0.55)">{milestoneSubtitle(mark.milestone)}</text>
        </g>
    );
}

function ringOpacity(mark: MilestoneMark): number {
    if (mark.kind === 'active' || mark.kind === 'done') return 1;
    return mark.kind === 'someday' ? 0.5 : 0.75;
}

/** One path's road on the Paths overview, with its milestone rings, checkpoint ticks and pace markers. */
export const PathRoadSvg = memo(function PathRoadSvg({ road, scale, shape, edges, onOpenMilestone }: Props) {
    const id = useId().replace(/:/g, '');
    const { path } = road;
    const geometry = roadGeometry(roadPhase(path.id), shape === 'CURVED');
    const height = scale.height;
    const rings = milestoneMarks(road.milestones, scale);
    const ticks = checkpointMarks(road.milestones, scale);
    const paces = paceMarks(road.milestones, scale);

    return (
        <svg width={COLUMN_WIDTH} height={height} viewBox={`0 0 ${COLUMN_WIDTH} ${height}`} role="img" aria-label={`${path.name} path`}
             style={{ overflow: 'visible' }}>
            <RoadBody road={road} scale={scale} geometry={geometry} edges={edges} brightUntil={brightUntilY(rings)}
                      width={COLUMN_WIDTH} id={id} />

            {ticks.map(({ checkpoint, y }) => {
                const x = geometry.center(y);
                const half = geometry.width(y) / 2;
                return (
                    <g key={checkpoint.id} className="path-checkpoint" data-tip={checkpointLabel(checkpoint)}>
                        <line x1={x - half + 3} x2={x + half - 3} y1={y} y2={y} stroke={mixHex(path.color, FUTURE_GREY, 0.3)}
                              strokeWidth={1.5} opacity={checkpoint.reachedOn ? 0.5 : 0.9} />
                        <line x1={x - half} x2={x + half} y1={y} y2={y} stroke="transparent" strokeWidth={10} pointerEvents="stroke" />
                    </g>
                );
            })}

            {rings.map(mark => {
                const x = geometry.center(mark.y);
                const half = geometry.width(mark.y) / 2 + 7;
                const strong = mark.kind === 'active' || mark.kind === 'done';
                const stroke = mark.kind === 'done' ? path.color : mixHex(path.color, FUTURE_GREY, mark.kind === 'active' ? 0.5 : 0.25);
                const open = () => onOpenMilestone(mark.milestone);
                return (
                    <g key={mark.milestone.id} role="button" tabIndex={0} aria-label={`Milestone ${mark.milestone.name}`}
                       className="path-milestone" onClick={open}
                       onKeyDown={(event: KeyboardEvent) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(); } }}>
                        <ellipse cx={x} cy={mark.y} rx={half} ry={Math.max(2.5, half * 0.28)} fill="none" stroke={stroke}
                                 strokeWidth={strong ? 2.4 : 1.5} opacity={ringOpacity(mark)} />
                        <ellipse cx={x} cy={mark.y} rx={half + 4} ry={Math.max(8, half * 0.4)} fill="transparent" />
                        <RingLabel geometry={geometry} mark={mark} ringHalfWidth={half} />
                    </g>
                );
            })}

            {paces.map(mark => {
                const x = geometry.center(mark.y);
                // Ring labels sit on the side the road curves away from; a pace label near a ring takes the other side.
                const ringSide = x > CENTER_X + 4;
                const left = nearRingLabel(mark.y, rings.map(ring => ring.y)) ? !ringSide : ringSide;
                const textX = left ? x - 10 : x + 10;
                return (
                    <g key={mark.key} className="path-pace" data-tip={`${mark.name} at recent pace · ${shortDate(mark.projectedOn)}`}>
                        <circle cx={x} cy={mark.y} r={4} fill="#050507" stroke={REINFORCE_LOW} strokeWidth={1.8} />
                        <circle cx={x} cy={mark.y} r={9} fill="transparent" />
                        {mark.milestone && (
                            <g fill={REINFORCE_LOW} textAnchor={left ? 'end' : 'start'}>
                                <text x={textX} y={mark.y - 2} fontSize={10.5} fontWeight={700}>at recent pace</text>
                                <text x={textX} y={mark.y + 10} fontSize={10.5}>{shortDate(mark.projectedOn)}</text>
                            </g>
                        )}
                    </g>
                );
            })}
            <RoadTodayMarker road={road} geometry={geometry} id={id} />
        </svg>
    );
});
