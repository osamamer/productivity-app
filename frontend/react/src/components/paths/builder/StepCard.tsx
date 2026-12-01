import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import { Box, ButtonBase, Typography } from '@mui/material';
import type { Checkpoint } from '../../../types/Path';
import { shortDate, stepSummary } from '../milestoneText';
import { REINFORCE_LOW } from '../roadStyle';

interface Props {
    checkpoint: Checkpoint;
    color: string;
    onOpen: () => void;
}

const RING = 22;
const STROKE = 3;

/** How far along a step is, as a small ring in the path's colour. */
function ProgressRing({ progress, color }: { progress: number; color: string }) {
    const radius = (RING - STROKE) / 2;
    const circumference = 2 * Math.PI * radius;
    return (
        <svg width={RING} height={RING} viewBox={`0 0 ${RING} ${RING}`} aria-hidden="true" style={{ transform: 'rotate(-90deg)' }}>
            <circle cx={RING / 2} cy={RING / 2} r={radius} fill="none" stroke="currentColor" strokeOpacity={0.15} strokeWidth={STROKE} />
            <circle cx={RING / 2} cy={RING / 2} r={radius} fill="none" stroke={color} strokeWidth={STROKE} strokeLinecap="round"
                    strokeDasharray={`${circumference * progress} ${circumference}`} />
        </svg>
    );
}

/** A step in its destination's list: done or how far along, what measures it, its date and pace. */
export function StepCard({ checkpoint, color, onOpen }: Props) {
    const reached = Boolean(checkpoint.reachedOn);
    const late = !reached && Boolean(checkpoint.projectedOn && checkpoint.targetDate && checkpoint.projectedOn > checkpoint.targetDate);
    const tasks = checkpoint.taskCount > 0 ? ` · ${checkpoint.completedTaskCount} of ${checkpoint.taskCount} tasks` : '';
    return (
        <ButtonBase onClick={onOpen} aria-label={`Open step ${checkpoint.name}`}
                    sx={{ display: 'grid', gridTemplateColumns: `${RING}px minmax(0, 1fr) auto`, gap: 1.25, alignItems: 'center', textAlign: 'left',
                        px: 1.25, py: 1, borderRadius: 2, border: 1, borderColor: 'divider', '&:hover': { bgcolor: 'action.hover' } }}>
            {reached
                ? <CheckCircleRoundedIcon sx={{ color, fontSize: RING + 2, ml: '-1px' }} />
                : <ProgressRing progress={checkpoint.progress} color={color} />}
            <Box sx={{ minWidth: 0 }}>
                <Typography variant="body2" fontWeight={700} noWrap>{checkpoint.name}</Typography>
                <Typography variant="caption" color="text.secondary" component="div" noWrap>
                    {checkpoint.metric.statName ?? 'Deleted stat'} · {stepSummary(checkpoint)}{tasks}
                </Typography>
            </Box>
            <Box sx={{ textAlign: 'right' }}>
                {checkpoint.targetDate && (
                    <Typography variant="caption" color={reached ? 'text.secondary' : 'text.primary'} component="div" fontWeight={600}>
                        {shortDate(checkpoint.targetDate)}
                    </Typography>
                )}
                {late && checkpoint.projectedOn && (
                    <Typography variant="caption" component="div" sx={{ color: REINFORCE_LOW }}>pace {shortDate(checkpoint.projectedOn)}</Typography>
                )}
                {!reached && !late && (
                    <Typography variant="caption" color="text.secondary" component="div">{Math.round(checkpoint.progress * 100)}%</Typography>
                )}
            </Box>
        </ButtonBase>
    );
}
